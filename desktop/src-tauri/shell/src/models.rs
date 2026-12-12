//! Lasting av ansikts/øye-modeller (V1, vei A). Modeller ligger i `<app-data>/models/`
//! med et manifest per modell (se `fjell_models::manifest`). Lasteporten verifiserer
//! hash, størrelse og lisens før noe kjøres — ingen nettverk.
//!
//! **Safe default:** hvis ingen modell finnes, eller verifiseringen feiler, brukes
//! `NullEyeAnalyzer`/`NullFaceAnalyzer` (aldri falske «ingen funn»). Appen viser
//! «ikke analysert» (`Unavailable`) til en modell er lagt inn og godkjent.

use fjell_core::model::{EyeAnalyzer, FaceAnalyzer, NullEyeAnalyzer, NullFaceAnalyzer};
use fjell_models::{FacePipeline, ModelEyeAnalyzer, OnnxFactory, SessionFactory, YunetInput};
use std::path::Path;
use std::sync::Arc;

/// Definisjon av de to analysatorene som kan tas i bruk.
pub struct Analyzers {
    pub eye: Arc<dyn EyeAnalyzer>,
    pub face: Arc<dyn FaceAnalyzer>,
}

/// Laster analysatorer fra `<data_dir>/models/`. Ingen modell => Null (safe default).
/// Vei A ansiktsanalyse bruker **YuNet** (detektor) + **SFace** (embedder) som to modeller;
/// begge må finnes for en fungerende ansiktspipeline, ellers Null (Unavailable).
pub fn load_analyzers(data_dir: &Path) -> Analyzers {
    let models_dir = data_dir.join("models");
    let factory = OnnxFactory;

    // Ansiktspipeline: YuNet + SFace. Begge må lastes og åpnes, ellers Null.
    let face: Arc<dyn FaceAnalyzer> = match load_face_pipeline(&models_dir, &factory) {
        Ok(Some(p)) => Arc::new(p),
        _ => Arc::new(NullFaceAnalyzer),
    };

    // Øyemodell er valgfri: hvis ingen `eye.json`, Null (Unavailable).
    let eye_path = models_dir.join("eye.json");
    let eye: Arc<dyn EyeAnalyzer> = if eye_path.exists() {
        Arc::new(ModelEyeAnalyzer::from_manifest_path(&eye_path, &factory))
    } else {
        Arc::new(NullEyeAnalyzer)
    };

    Analyzers { eye, face }
}

/// Bygger en `FacePipeline` fra `yunet.json` + `sface.json`. Returnerer `Ok(None)` hvis
/// en eller begge mangler (safe default: Null-analysator).
fn load_face_pipeline(
    models_dir: &Path,
    factory: &dyn SessionFactory,
) -> Result<Option<FacePipeline>, String> {
    let yunet_path = models_dir.join("yunet.json");
    let sface_path = models_dir.join("sface.json");
    if !yunet_path.exists() || !sface_path.exists() {
        return Ok(None);
    }

    let yunet = fjell_models::load_verified(&yunet_path, fjell_models::Purpose::Face)
        .map_err(|e| format!("yunet: {e}"))?;
    let sface = fjell_models::load_verified(&sface_path, fjell_models::Purpose::Face)
        .map_err(|e| format!("sface: {e}"))?;

    let yunet_session = factory.open(&yunet).map_err(|e| format!("yunet: {e}"))?;
    let sface_session = factory.open(&sface).map_err(|e| format!("sface: {e}"))?;

    let yunet_manifest = yunet.manifest().clone();
    let sface_manifest = sface.manifest().clone();

    // YuNet-innmat: erklært input_shape; 0 (dynamisk) gir standard 640×640.
    let (yw, yh) = match yunet_manifest.input_shape.as_slice() {
        [1, _, h, w] if *h > 0 && *w > 0 => (*w, *h),
        _ => (640, 640),
    };
    let yunet_input = YunetInput { w: yw, h: yh };

    // Terskler fra manifestene (kalibrert), med forsiktige standardverdier.
    let min_quality = sface_manifest
        .threshold(fjell_models::FACE_MIN_QUALITY)
        .unwrap_or(1.0);
    let score_threshold = yunet_manifest.threshold("face_min_score").unwrap_or(0.6);

    Ok(Some(FacePipeline::new(
        yunet_session,
        sface_session,
        yunet_manifest,
        sface_manifest,
        yunet_input,
        score_threshold,
        0.3,
        min_quality,
    )))
}
