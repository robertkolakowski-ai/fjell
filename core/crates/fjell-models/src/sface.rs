//! SFace-justering (vei A, embedding).
//!
//! Før en ansiktsembedding kan kjøres på SFace (input 112×112), må ansiktet justeres
//! (aligned) slik at det står i en standard posisjon. YuNet leverer 5 landemerker:
//! høyre øye, venstre øye, nese, høyre munnvik, venstre munnvik. Vi bruker øye-paret
//! til å estimere ansiktets størrelse og sentrum, og definerer en 112×112-utsnittsboks
//! som kan brukes til å skjære/skaliere bildet før innmat til SFace.
//!
//! **Ren geometri — ingen bildebehandling-avhengighet.** Funksjonene her tar landemerker
//! og bildestørrelse og returnerer kuttboks/skaleringsfaktorer, slik at logikken kan
//! testes med kjente verdier uten en ekte modellfil. Bilde-krigingen (warping) skjer
//! i adapteren over et `Thumb`.

use crate::yunet::FaceDetection;

/// Standard SFace-innmat: 112×112.
pub const SFACE_SIZE: usize = 112;

/// Estimert ansiktsstørrelse (i pixler) fra avstanden mellom øynene.
/// SFace forventer at avstanden mellom øynene er omtrent 0,5 × ansiktsstørrelsen.
pub fn face_size_from_eyes(lm: &[(f32, f32); 5]) -> f32 {
    let (x1, y1) = lm[0]; // høyre øye
    let (x2, y2) = lm[1]; // venstre øye
    let eye_dist = ((x2 - x1).powi(2) + (y2 - y1).powi(2)).sqrt();
    // Ansiktsstørrelse ≈ 2 × øyeavstand (øyne sitter ca. i overkant midt i ansiktet).
    (eye_dist * 2.0).max(SFACE_SIZE as f32)
}

/// Sentralpunktet for ansiktet: midpunktet mellom øynene, flyttet nedover for å
/// centrere ansiktsutsnittet (øyne er ca. 1/3 opp fra toppen av ansiktet).
pub fn face_center(lm: &[(f32, f32); 5]) -> (f32, f32) {
    let (x1, y1) = lm[0];
    let (x2, y2) = lm[1];
    let mid_eye = ((x1 + x2) / 2.0, (y1 + y2) / 2.0);
    // Ansiktets sentrum er ca. 1,6 × øyeavstand nedenfor øye-midtpunktet.
    let eye_dist = ((x2 - x1).powi(2) + (y2 - y1).powi(2)).sqrt();
    (mid_eye.0, mid_eye.1 + eye_dist * 1.6)
}

/// Beregn kuttboksen (i pixler, centrert på ansiktet) for et 112×112 SFace-utsnitt.
/// Returnerer (x, y, w, h) i pixler; `scale` er faktoren for å nå 112 px fra estimert
/// ansiktsstørrelse.
pub fn crop_box(det: &FaceDetection, target: usize) -> (f32, f32, f32, f32, f32) {
    let size = face_size_from_eyes(&det.landmarks);
    let (cx, cy) = face_center(&det.landmarks);
    let scale = target as f32 / size;
    let side = target as f32 / scale;
    let x = cx - side / 2.0;
    let y = cy - side / 2.0;
    (x, y, side, side, scale)
}

/// Skaleringsfaktor for å nå SFace-innmat fra ansiktets estimerte størrelse.
pub fn scale_to_sface(lm: &[(f32, f32); 5]) -> f32 {
    SFACE_SIZE as f32 / face_size_from_eyes(lm)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn face_with_eyes(rx: f32, ry: f32, lx: f32, ly: f32) -> FaceDetection {
        FaceDetection {
            x: 0.0,
            y: 0.0,
            w: 100.0,
            h: 100.0,
            score: 0.9,
            landmarks: [(rx, ry), (lx, ly), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
        }
    }

    #[test]
    fn face_size_grows_with_eye_distance() {
        let small = face_with_eyes(100.0, 100.0, 120.0, 100.0); // øyeavstand 20
        let big = face_with_eyes(100.0, 100.0, 160.0, 100.0); // øyeavstand 60
        assert!(face_size_from_eyes(&small.landmarks) < face_size_from_eyes(&big.landmarks));
        // 20 × 2 = 40, men minimum 112.
        assert_eq!(face_size_from_eyes(&small.landmarks), 112.0);
        assert!((face_size_from_eyes(&big.landmarks) - 120.0).abs() < 1e-4);
    }

    #[test]
    fn face_center_below_eyes() {
        // Øyne på (100,100) og (160,100): midtpunkt (130,100), øyeavstand 60 → sentrum (130, 196).
        let f = face_with_eyes(100.0, 100.0, 160.0, 100.0);
        let (cx, cy) = face_center(&f.landmarks);
        assert!((cx - 130.0).abs() < 1e-4);
        assert!((cy - 196.0).abs() < 1e-4);
    }

    #[test]
    fn crop_box_is_square_and_centered() {
        // Ansikt med øyeavstand 60 → size 120, center (130,196), scale 112/120.
        let f = face_with_eyes(100.0, 100.0, 160.0, 100.0);
        let (x, y, w, h, scale) = crop_box(&f, SFACE_SIZE);
        assert_eq!(w, h);
        assert!((w - 120.0).abs() < 1e-4);
        assert!((scale - 112.0 / 120.0).abs() < 1e-4);
        // Centrum i boksen er ansiktssenteret.
        assert!((x + w / 2.0 - 130.0).abs() < 1e-4);
        assert!((y + h / 2.0 - 196.0).abs() < 1e-4);
    }

    #[test]
    fn scale_to_sface_shrinks_large_faces() {
        // Stor ansikt (øyeavstand 60, size 120) → skal 0,933 ned til 112.
        let f = face_with_eyes(100.0, 100.0, 160.0, 100.0);
        assert!((scale_to_sface(&f.landmarks) - 112.0 / 120.0).abs() < 1e-4);
    }
}
