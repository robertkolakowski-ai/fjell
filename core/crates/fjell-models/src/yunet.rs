//! YuNet-dekoding (vei A, detektor).
//!
//! YuNet har **12 utganger**: for hver av tre skalaer (8, 16, 32) kommer `cls`, `obj`,
//! `bbox` og `kps` som separate tensors. Denne modulen tar rå utganger (som `Tensor`-array)
//! og dekoder dem til ansiktsobservasjoner: normaliserte bokser, kvalitet og 5 landemerker.
//!
//! **Ren logikk — ingen tract-avhengighet.** Kan testes med konstrukerte verdier uten en
//! ekte modellfil. OnnxSession må senere levere alle utganger (se `run_all`); denne
//! dekoderen tar bare det som gis.
//!
//! Rækkefølge på utganger skal være (per skala `s` i [8, 16, 32]):
//! `cls_s`, `obj_s`, `bbox_s`, `kps_s` — totalt 12, i samme rekkefølge som tensorene comes.
//! Vi identifiserer utganger via **form** (`C = 1, 4, 10`), ikke indeks, for å være robust
//! mot forskjellig rekkefølge fra ONNX-eksporteringen.

use crate::session::Tensor;

/// Oppløsningen (i modell-piksler) YuNet opererer på — input tensor `[1,3,H,W]`.
#[derive(Debug, Clone, PartialEq)]
pub struct YunetInput {
    pub w: usize,
    pub h: usize,
}

/// En detektert ansiktsboks (pixler i originalbilde) + 5 landemerker.
#[derive(Debug, Clone, PartialEq)]
pub struct FaceDetection {
    /// x, y i pixler (høyre hjørne av boksens topp-venstre).
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    /// Kvalitet 0..1 = sqrt(cls * obj).
    pub score: f32,
    /// 5 landemerker i pixler: høyre øye, venstre øye, nese, høyre munnvik, venstre munnvik.
    pub landmarks: [(f32, f32); 5],
}

/// IoU mellom to bokser.
pub fn iou(a: &FaceDetection, b: &FaceDetection) -> f32 {
    let x1 = a.x.max(b.x);
    let y1 = a.y.max(b.y);
    let x2 = (a.x + a.w).min(b.x + b.w);
    let y2 = (a.y + a.h).min(b.y + b.h);
    let inter = (x2 - x1).max(0.0) * (y2 - y1).max(0.0);
    inter / (a.w * a.h + b.w * b.h - inter).max(1e-6)
}

/// (cls, obj, bbox, kps), hver med tre skalaer.
type SplitOuts = (Vec<Tensor>, Vec<Tensor>, Vec<Tensor>, Vec<Tensor>);

/// Deler opp `outs` i fire grupper (cls, obj, bbox, kps) — hver med 3 skalaer.
/// Bruker samme indeks-basert mapping som spiken: YuNet-eksportering er
/// `cls_8,16,32, obj_8,16,32, bbox_8,16,32, kps_8,16,32` (12 utganger), og
/// `i / 3` + sluttdimensjonen avgjør kategorien.
fn split_by_shape(outs: &[Tensor]) -> Result<SplitOuts, &'static str> {
    if outs.len() != 12 {
        return Err("forventet 12 YuNet-utganger");
    }
    let mut cls = Vec::new();
    let mut obj = Vec::new();
    let mut bbox = Vec::new();
    let mut kps = Vec::new();
    for (i, t) in outs.iter().enumerate() {
        let c = t.shape.last().copied().unwrap_or(0);
        let slot = i / 3;
        match (c, slot) {
            (1, 0) => cls.push(t.clone()),
            (1, 1) => obj.push(t.clone()),
            (4, 2) => bbox.push(t.clone()),
            (10, 3) => kps.push(t.clone()),
            _ => return Err("uventet YuNet-utgang (form/indeks)"),
        }
    }
    Ok((cls, obj, bbox, kps))
}

/// Dekoder rå YuNet-utganger til ansiktsobservasjoner. `input` er modellens input-størrelse
/// (h, w), `img_w`/`img_h` er originalbildestørrelsen for skalering tilbake.
/// Terskel for score (sqrt(cls*obj)) er 0.6; NMS med IoU 0.3.
pub fn decode(
    outs: &[Tensor],
    input: &YunetInput,
    img_w: f32,
    img_h: f32,
    score_threshold: f32,
    nms_iou: f32,
) -> Result<Vec<FaceDetection>, &'static str> {
    let (cls_t, obj_t, bbox_t, kps_t) = split_by_shape(outs)?;
    let strides = [8usize, 16, 32];
    let mut dets: Vec<FaceDetection> = Vec::new();

    for si in 0..3 {
        let stride = strides[si];
        let cols = input.w / stride;
        let rows = input.h / stride;
        let cls = &cls_t[si].data;
        let obj = &obj_t[si].data;
        let bbox = &bbox_t[si].data;
        let kps = &kps_t[si].data;
        for r in 0..rows {
            for c in 0..cols {
                let idx = r * cols + c;
                let s = (cls[idx].clamp(0.0, 1.0) * obj[idx].clamp(0.0, 1.0)).sqrt();
                if s < score_threshold {
                    continue;
                }
                let b = &bbox[idx * 4..idx * 4 + 4];
                let cx = (c as f32 + b[0]) * stride as f32;
                let cy = (r as f32 + b[1]) * stride as f32;
                let bw = b[2].exp() * stride as f32;
                let bh = b[3].exp() * stride as f32;
                // Skalering fra modell-størrelse til originalbilde.
                let sx = img_w / input.w as f32;
                let sy = img_h / input.h as f32;
                let k = &kps[idx * 10..idx * 10 + 10];
                let mut lm = [(0.0, 0.0); 5];
                for j in 0..5 {
                    lm[j] = (
                        (k[2 * j] + c as f32) * stride as f32 * sx,
                        (k[2 * j + 1] + r as f32) * stride as f32 * sy,
                    );
                }
                dets.push(FaceDetection {
                    x: (cx - bw / 2.0) * sx,
                    y: (cy - bh / 2.0) * sy,
                    w: bw * sx,
                    h: bh * sy,
                    score: s,
                    landmarks: lm,
                });
            }
        }
    }

    // NMS: behold høyest score først, sløyf lavest IoU.
    dets.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut keep = Vec::new();
    for d in &dets {
        if keep.iter().all(|k| iou(k, d) < nms_iou) {
            keep.push(d.clone());
        }
    }
    Ok(keep)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(c: usize, data: Vec<f32>) -> Tensor {
        Tensor {
            shape: vec![1, 1, c],
            data,
        }
    }

    /// Bygger 12 YuNet-utganger i rekkefølge cls×3, obj×3, bbox×3, kps×3.
    fn outs_from(
        cls: [Vec<f32>; 3],
        obj: [Vec<f32>; 3],
        bbox: [Vec<f32>; 3],
        kps: [Vec<f32>; 3],
    ) -> Vec<Tensor> {
        let mut v = Vec::with_capacity(12);
        for x in &cls {
            v.push(t(1, x.clone()));
        }
        for x in &obj {
            v.push(t(1, x.clone()));
        }
        for x in &bbox {
            v.push(t(4, x.clone()));
        }
        for x in &kps {
            v.push(t(10, x.clone()));
        }
        v
    }

    #[test]
    fn iou_overlapping() {
        let a = FaceDetection {
            x: 0.0,
            y: 0.0,
            w: 10.0,
            h: 10.0,
            score: 0.9,
            landmarks: [(0.0, 0.0); 5],
        };
        let b = FaceDetection {
            x: 5.0,
            y: 0.0,
            w: 10.0,
            h: 10.0,
            score: 0.8,
            landmarks: [(0.0, 0.0); 5],
        };
        // 50 px² overlapp / (100 + 100 - 50) = 1/3
        assert!((iou(&a, &b) - 1.0 / 3.0).abs() < 1e-4);
    }

    #[test]
    fn iou_disjoint_is_zero() {
        let a = FaceDetection {
            x: 0.0,
            y: 0.0,
            w: 10.0,
            h: 10.0,
            score: 0.9,
            landmarks: [(0.0, 0.0); 5],
        };
        let b = FaceDetection {
            x: 20.0,
            y: 20.0,
            w: 10.0,
            h: 10.0,
            score: 0.8,
            landmarks: [(0.0, 0.0); 5],
        };
        assert_eq!(iou(&a, &b), 0.0);
    }

    #[test]
    fn decode_empty_when_below_threshold() {
        // All-zero utganger: score 0 < 0.6 → ingen deteksjoner.
        let input = YunetInput { w: 640, h: 640 };
        let zero = vec![0.0f32; 640 * 640];
        let z4 = vec![0.0f32; 640 * 640 * 4];
        let z10 = vec![0.0f32; 640 * 640 * 10];
        let outs = outs_from(
            [zero.clone(), zero.clone(), zero.clone()],
            [zero.clone(), zero.clone(), zero.clone()],
            [z4.clone(), z4.clone(), z4.clone()],
            [z10.clone(), z10.clone(), z10.clone()],
        );
        let dets = decode(&outs, &input, 640.0, 640.0, 0.6, 0.3).unwrap();
        assert!(dets.is_empty());
    }

    #[test]
    fn decode_finds_one_face() {
        // 640×640, ett ansikt i midten med score 0.9.
        // Skala 8: cols=rows=80, midt-pixel (40,40) → idx 40*80+40=3240.
        let mut cls0 = vec![0.0f32; 640 * 640];
        let mut obj0 = vec![0.0f32; 640 * 640];
        cls0[3240] = 0.9;
        obj0[3240] = 0.9;
        let bbox0 = vec![0.0f32; 640 * 640 * 4];
        let kps0 = vec![0.0f32; 640 * 640 * 10];
        let zero = vec![0.0f32; 640 * 640];
        let input = YunetInput { w: 640, h: 640 };
        let outs = outs_from(
            [cls0.clone(), zero.clone(), zero.clone()],
            [obj0.clone(), zero.clone(), zero.clone()],
            [
                bbox0.clone(),
                vec![0.0; 640 * 640 * 4],
                vec![0.0; 640 * 640 * 4],
            ],
            [
                kps0.clone(),
                vec![0.0; 640 * 640 * 10],
                vec![0.0; 640 * 640 * 10],
            ],
        );
        let dets = decode(&outs, &input, 640.0, 640.0, 0.6, 0.3).unwrap();
        assert_eq!(dets.len(), 1);
        assert!((dets[0].score - 0.9).abs() < 1e-4);
        // Boksen skal være rundt (320,320) med w=h=8.
        assert!((dets[0].x - 316.0).abs() < 1e-3);
        assert!((dets[0].y - 316.0).abs() < 1e-3);
        assert!((dets[0].w - 8.0).abs() < 1e-3);
        assert!((dets[0].h - 8.0).abs() < 1e-3);
    }

    #[test]
    fn nms_keeps_highest_score() {
        // To overlapping bokser: behold den med høyest score.
        let input = YunetInput { w: 640, h: 640 };
        // Skala 8: cols=rows=80. To nabo-pixeler 3240 og 3241 med høy score.
        let mut cls0 = vec![0.0f32; 640 * 640];
        let mut obj0 = vec![0.0f32; 640 * 640];
        cls0[3240] = 0.9;
        obj0[3240] = 0.9;
        cls0[3241] = 0.8;
        obj0[3241] = 0.8;
        // Bokser 24 px brede (exp(ln 3) * stride 8), 8 px forskjøvet: IoU 0,5 > nms 0,3.
        let mut bbox0 = vec![0.0f32; 640 * 640 * 4];
        for cell in [3240usize, 3241] {
            bbox0[cell * 4 + 2] = 3f32.ln();
            bbox0[cell * 4 + 3] = 3f32.ln();
        }
        let kps0 = vec![0.0f32; 640 * 640 * 10];
        let zero = vec![0.0f32; 640 * 640];
        let outs = outs_from(
            [cls0.clone(), zero.clone(), zero.clone()],
            [obj0.clone(), zero.clone(), zero.clone()],
            [
                bbox0.clone(),
                vec![0.0; 640 * 640 * 4],
                vec![0.0; 640 * 640 * 4],
            ],
            [
                kps0.clone(),
                vec![0.0; 640 * 640 * 10],
                vec![0.0; 640 * 640 * 10],
            ],
        );
        let dets = decode(&outs, &input, 640.0, 640.0, 0.6, 0.3).unwrap();
        // To nabo-pixeler med IoU ~1 → én beholdes (høyest score).
        assert_eq!(dets.len(), 1);
        assert!((dets[0].score - 0.9).abs() < 1e-4);
    }
}
