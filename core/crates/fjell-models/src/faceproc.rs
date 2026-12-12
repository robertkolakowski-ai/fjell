//! Ren Rust-etterbehandling for ansiktsparet YuNet (deteksjon) + SFace (embedding). Ingen runtime her:
//! alt tar og gir tensorer og tall, så det kan testes uten modellfiler.
//!
//! Konvensjoner (som OpenCV Zoo / `FaceDetectorYN` / `FaceRecognizerSF`):
//! - YuNet: inndata `[1,3,H,W]` i BGR, 0..255 uten normalisering. Utdata i rekkefølgen
//!   `cls_{8,16,32}`, `obj_{8,16,32}`, `bbox_{8,16,32}`, `kps_{8,16,32}`; `H` og `W` må gå opp i 32.
//! - SFace: inndata `[1,3,112,112]` i RGB, 0..255, justert ansikt (5 landemerker); utdata er 128 tall.

use crate::error::ModelError;
use crate::session::Tensor;
use fjell_core::model::{FaceBox, Thumb, ThumbFmt};

/// Referansepunkter for 112×112-justering (øyne, nese, munnvik; venstre i bildet først).
pub const ALIGN_REF: [[f32; 2]; 5] = [
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041],
];
/// Side på SFace-inndata.
pub const ALIGN_SIZE: usize = 112;
const STRIDES: [usize; 3] = [8, 16, 32];
/// IoU-grense i NMS (samme som OpenCV-standard).
pub const NMS_IOU: f32 = 0.3;

/// Ett ansikt i miniatyrens pikselkoordinater.
#[derive(Clone, Debug, PartialEq)]
pub struct Detection {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub score: f32,
    /// Fem landemerker (x, y) i miniatyrens piksler.
    pub kps: [[f32; 2]; 5],
}

fn rgb(thumb: &Thumb, x: usize, y: usize) -> [f32; 3] {
    let bpp = thumb.fmt.bytes_per_pixel();
    let o = (y * thumb.w as usize + x) * bpp;
    match thumb.fmt {
        ThumbFmt::Gray8 => [f32::from(thumb.data[o]); 3],
        ThumbFmt::Rgba8 => [
            f32::from(thumb.data[o]),
            f32::from(thumb.data[o + 1]),
            f32::from(thumb.data[o + 2]),
        ],
    }
}

/// Bilineær prøve i pikselsenter-koordinater; utenfor bildet gir svart (0).
fn sample(thumb: &Thumb, fx: f32, fy: f32) -> [f32; 3] {
    let (tw, th) = (thumb.w as i64, thumb.h as i64);
    let (x0, y0) = (fx.floor(), fy.floor());
    let (ax, ay) = (fx - x0, fy - y0);
    let (x0, y0) = (x0 as i64, y0 as i64);
    let mut out = [0.0f32; 3];
    for (dx, dy, wgt) in [
        (0, 0, (1.0 - ax) * (1.0 - ay)),
        (1, 0, ax * (1.0 - ay)),
        (0, 1, (1.0 - ax) * ay),
        (1, 1, ax * ay),
    ] {
        let (x, y) = (x0 + dx, y0 + dy);
        if x < 0 || y < 0 || x >= tw || y >= th || wgt == 0.0 {
            continue;
        }
        let p = rgb(thumb, x as usize, y as usize);
        for c in 0..3 {
            out[c] += p[c] * wgt;
        }
    }
    out
}

/// Legger miniatyren inn i `win_w × win_h` uten å strekke (øvre venstre hjørne, resten svart).
/// Returnerer BGR-tensor `[1,3,H,W]` og skaleringen miniatyr→vindu.
pub fn letterbox_bgr(
    thumb: &Thumb,
    win_w: usize,
    win_h: usize,
) -> Result<(Tensor, f32), ModelError> {
    let (tw, th) = (thumb.w as usize, thumb.h as usize);
    if tw == 0 || th == 0 || thumb.data.len() != tw * th * thumb.fmt.bytes_per_pixel() {
        return Err(ModelError::Run("thumb has inconsistent size".into()));
    }
    let scale = (win_w as f32 / tw as f32).min(win_h as f32 / th as f32);
    let (nw, nh) = (
        ((tw as f32 * scale).round() as usize).clamp(1, win_w),
        ((th as f32 * scale).round() as usize).clamp(1, win_h),
    );
    let mut data = vec![0.0f32; 3 * win_w * win_h];
    for y in 0..nh {
        let sy = (y as f32 + 0.5) / scale - 0.5;
        for x in 0..nw {
            let sx = (x as f32 + 0.5) / scale - 0.5;
            let p = sample(
                thumb,
                sx.clamp(0.0, tw as f32 - 1.0),
                sy.clamp(0.0, th as f32 - 1.0),
            );
            let i = y * win_w + x;
            data[i] = p[2];
            data[win_w * win_h + i] = p[1];
            data[2 * win_w * win_h + i] = p[0];
        }
    }
    Ok((Tensor::new(vec![1, 3, win_h, win_w], data)?, scale))
}

fn iou(a: &Detection, b: &Detection) -> f32 {
    let (x1, y1) = (a.x.max(b.x), a.y.max(b.y));
    let (x2, y2) = ((a.x + a.w).min(b.x + b.w), (a.y + a.h).min(b.y + b.h));
    let inter = (x2 - x1).max(0.0) * (y2 - y1).max(0.0);
    let union = a.w * a.h + b.w * b.h - inter;
    if union <= 0.0 {
        0.0
    } else {
        inter / union
    }
}

/// Dekoder YuNets tolv utdata til ansikter i vinduets koordinater, filtrert på `min_score` og NMS.
pub fn decode_yunet(
    outs: &[Tensor],
    win_w: usize,
    win_h: usize,
    min_score: f32,
) -> Result<Vec<Detection>, ModelError> {
    if outs.len() != 12 {
        return Err(ModelError::BadOutputShape {
            expected: vec![12],
            actual: vec![outs.len()],
        });
    }
    let mut dets = Vec::new();
    for (i, &stride) in STRIDES.iter().enumerate() {
        let (cols, rows) = (win_w / stride, win_h / stride);
        let n = cols * rows;
        let (cls, obj, bbox, kps) = (&outs[i], &outs[3 + i], &outs[6 + i], &outs[9 + i]);
        for (t, w) in [(cls, 1), (obj, 1), (bbox, 4), (kps, 10)] {
            if t.shape != [1, n, w] {
                return Err(ModelError::BadOutputShape {
                    expected: vec![1, n, w],
                    actual: t.shape.clone(),
                });
            }
        }
        for idx in 0..n {
            let (r, c) = ((idx / cols) as f32, (idx % cols) as f32);
            let score = (cls.data[idx].clamp(0.0, 1.0) * obj.data[idx].clamp(0.0, 1.0)).sqrt();
            if !score.is_finite() {
                return Err(ModelError::BadOutputValue(
                    "non-finite detection score".into(),
                ));
            }
            if score < min_score {
                continue;
            }
            let s = stride as f32;
            let b = &bbox.data[idx * 4..idx * 4 + 4];
            let (cx, cy) = ((c + b[0]) * s, (r + b[1]) * s);
            let (w, h) = (b[2].exp() * s, b[3].exp() * s);
            let k = &kps.data[idx * 10..idx * 10 + 10];
            let mut pts = [[0.0f32; 2]; 5];
            for (n, p) in pts.iter_mut().enumerate() {
                *p = [(c + k[2 * n]) * s, (r + k[2 * n + 1]) * s];
            }
            if ![cx, cy, w, h].iter().all(|v| v.is_finite()) {
                return Err(ModelError::BadOutputValue("non-finite box".into()));
            }
            dets.push(Detection {
                x: cx - w / 2.0,
                y: cy - h / 2.0,
                w,
                h,
                score,
                kps: pts,
            });
        }
    }
    dets.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut kept: Vec<Detection> = Vec::new();
    for d in dets {
        if kept.iter().all(|k| iou(k, &d) <= NMS_IOU) {
            kept.push(d);
        }
    }
    Ok(kept)
}

/// Boks i promille av miniatyren (klemt til 0..=1000).
pub fn to_promille(d: &Detection, tw: f32, th: f32) -> FaceBox {
    let pm = |v: f32, d: f32| ((v / d).clamp(0.0, 1.0) * 1000.0).round() as u16;
    let (x2, y2) = (d.x + d.w, d.y + d.h);
    let (x, y) = (pm(d.x, tw), pm(d.y, th));
    FaceBox {
        x,
        y,
        w: pm(x2, tw).saturating_sub(x),
        h: pm(y2, th).saturating_sub(y),
    }
}

/// Likhetstransform (rotasjon, uniform skala, forskyvning) fra `src` til `dst` (minste kvadraters, Umeyama).
/// Returnerer `[a, b, tx, ty]` slik at `x' = a x - b y + tx`, `y' = b x + a y + ty`.
pub fn similarity(src: &[[f32; 2]; 5], dst: &[[f32; 2]; 5]) -> Option<[f32; 4]> {
    let mean = |p: &[[f32; 2]; 5]| {
        let s = p
            .iter()
            .fold([0.0f32; 2], |a, q| [a[0] + q[0], a[1] + q[1]]);
        [s[0] / 5.0, s[1] / 5.0]
    };
    let (ms, md) = (mean(src), mean(dst));
    let (mut num_a, mut num_b, mut den) = (0.0f32, 0.0f32, 0.0f32);
    for (s, d) in src.iter().zip(dst) {
        let (sx, sy) = (s[0] - ms[0], s[1] - ms[1]);
        let (dx, dy) = (d[0] - md[0], d[1] - md[1]);
        num_a += sx * dx + sy * dy;
        num_b += sx * dy - sy * dx;
        den += sx * sx + sy * sy;
    }
    if den.is_nan() || den <= 1e-6 {
        return None;
    }
    let (a, b) = (num_a / den, num_b / den);
    let t = [
        md[0] - (a * ms[0] - b * ms[1]),
        md[1] - (b * ms[0] + a * ms[1]),
    ];
    Some([a, b, t[0], t[1]]).filter(|m| m.iter().all(|v| v.is_finite()))
}

/// Justert 112×112-utsnitt som RGB-tensor `[1,3,112,112]` (0..255) fra `kps` i miniatyrens piksler.
pub fn align_rgb(thumb: &Thumb, kps: &[[f32; 2]; 5]) -> Option<Tensor> {
    let [a, b, tx, ty] = similarity(kps, &ALIGN_REF)?;
    let det = a * a + b * b;
    if det.is_nan() || det <= 1e-9 {
        return None;
    }
    let n = ALIGN_SIZE;
    let mut data = vec![0.0f32; 3 * n * n];
    for y in 0..n {
        for x in 0..n {
            // Invers: src = M⁻¹ (dst − t). Pikselsenter-konvensjon: referansepunktene er i pikselkoordinater.
            let (dx, dy) = (x as f32 - tx, y as f32 - ty);
            let sx = (a * dx + b * dy) / det;
            let sy = (-b * dx + a * dy) / det;
            let p = sample(thumb, sx, sy);
            for (c, v) in p.iter().enumerate() {
                data[c * n * n + y * n + x] = *v;
            }
        }
    }
    Tensor::new(vec![1, 3, n, n], data).ok()
}

/// L2-normaliserer; `None` ved nullvektor eller ikke-endelige tall.
pub fn l2_normalize(v: &[f32]) -> Option<Vec<f32>> {
    let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if n.is_nan() || n <= 1e-9 || !n.is_finite() {
        return None;
    }
    Some(v.iter().map(|x| x / n).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thumb(w: u32, h: u32, v: u8) -> Thumb {
        Thumb::new(w, h, ThumbFmt::Rgba8, vec![v; (w * h * 4) as usize]).unwrap()
    }

    #[test]
    fn letterbox_keeps_aspect_and_pads() {
        let (t, s) = letterbox_bgr(&thumb(200, 100, 255), 64, 64).unwrap();
        assert_eq!(t.shape, vec![1, 3, 64, 64]);
        assert!((s - 0.32).abs() < 1e-6);
        assert_eq!(t.data[0], 255.0); // øverst til venstre er bilde
        assert_eq!(t.data[63 * 64 + 10], 0.0); // nederst er polstring
    }

    #[test]
    fn letterbox_orders_channels_bgr() {
        let rgba = vec![10, 20, 30, 255];
        let th = Thumb::new(1, 1, ThumbFmt::Rgba8, rgba).unwrap();
        let (t, _) = letterbox_bgr(&th, 4, 4).unwrap();
        assert_eq!((t.data[0], t.data[16], t.data[32]), (30.0, 20.0, 10.0));
    }

    fn zero_outs(w: usize, h: usize) -> Vec<Tensor> {
        let mut v = Vec::new();
        for width in [1, 1, 4, 10] {
            for s in STRIDES {
                let n = (w / s) * (h / s);
                v.push(Tensor::new(vec![1, n, width], vec![0.0; n * width]).unwrap());
            }
        }
        // omorganiser til cls(3), obj(3), bbox(3), kps(3)
        v
    }

    #[test]
    fn decode_finds_one_face_and_nms_merges_duplicates() {
        let (w, h) = (64, 64);
        let mut o = zero_outs(w, h);
        // stride 8 (8×8 ruter): rute (r=2,c=3) og nabo (r=2,c=4) peker på nesten samme boks
        for (idx, off) in [(2 * 8 + 3, 0.0f32), (2 * 8 + 4, -1.0)] {
            o[0].data[idx] = 0.9;
            o[3].data[idx] = 0.9;
            o[6].data[idx * 4] = off + 0.5;
            o[6].data[idx * 4 + 1] = 0.5;
            o[6].data[idx * 4 + 2] = 0.0; // exp(0) = 1 → 8 px
            o[6].data[idx * 4 + 3] = 0.0;
        }
        let d = decode_yunet(&o, w, h, 0.5).unwrap();
        assert_eq!(d.len(), 1, "{d:?}");
        assert!((d[0].score - 0.9).abs() < 1e-6);
        assert_eq!((d[0].w, d[0].h), (8.0, 8.0));
        assert!((d[0].x - 24.0).abs() < 1e-4 && (d[0].y - 16.0).abs() < 1e-4);
    }

    #[test]
    fn decode_threshold_and_bad_shapes() {
        let o = zero_outs(64, 64);
        assert!(decode_yunet(&o, 64, 64, 0.1).unwrap().is_empty());
        assert!(decode_yunet(&o[..11], 64, 64, 0.1).is_err());
        assert!(decode_yunet(&o, 128, 64, 0.1).is_err());
    }

    #[test]
    fn similarity_recovers_known_transform() {
        // dst = 2·R(30°)·src + (5, −3)
        let (c, s) = (
            30f32.to_radians().cos() * 2.0,
            30f32.to_radians().sin() * 2.0,
        );
        let src = ALIGN_REF;
        let mut dst = [[0.0f32; 2]; 5];
        for (d, p) in dst.iter_mut().zip(src) {
            *d = [c * p[0] - s * p[1] + 5.0, s * p[0] + c * p[1] - 3.0];
        }
        let m = similarity(&src, &dst).unwrap();
        for (got, want) in m.iter().zip([c, s, 5.0, -3.0]) {
            assert!((got - want).abs() < 1e-3, "{m:?}");
        }
        assert!(similarity(&[[1.0, 1.0]; 5], &dst).is_none());
    }

    #[test]
    fn align_identity_copies_the_reference_frame() {
        // Når landemerkene allerede ligger på referansen, er utsnittet bildet selv (112×112).
        let n = 112u32;
        let mut data = vec![0u8; (n * n * 4) as usize];
        for y in 0..n {
            for x in 0..n {
                let o = ((y * n + x) * 4) as usize;
                data[o] = x as u8;
                data[o + 1] = y as u8;
                data[o + 3] = 255;
            }
        }
        let th = Thumb::new(n, n, ThumbFmt::Rgba8, data).unwrap();
        let t = align_rgb(&th, &ALIGN_REF).unwrap();
        assert_eq!(t.shape, vec![1, 3, 112, 112]);
        assert!((t.data[50 * 112 + 60] - 60.0).abs() < 0.01); // R = x
        assert!((t.data[112 * 112 + 50 * 112 + 60] - 50.0).abs() < 0.01); // G = y
    }

    #[test]
    fn promille_clamps_and_l2() {
        let d = Detection {
            x: -10.0,
            y: 10.0,
            w: 300.0,
            h: 40.0,
            score: 1.0,
            kps: [[0.0; 2]; 5],
        };
        let b = to_promille(&d, 100.0, 100.0);
        assert_eq!((b.x, b.w), (0, 1000));
        assert_eq!((b.y, b.h), (100, 400));
        assert_eq!(l2_normalize(&[3.0, 4.0]).unwrap(), vec![0.6, 0.8]);
        assert!(l2_normalize(&[0.0, 0.0]).is_none());
    }
}
