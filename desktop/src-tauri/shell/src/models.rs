//! Lasting av ansikts/øye-modeller (V1, vei A). Modeller ligger i `<app-data>/models/`
//! med et manifest per modell (se `fjell_models::manifest`). Lasteporten verifiserer
//! hash, størrelse og lisens før noe kjøres — ingen nettverk.
//!
//! **Safe default:** hvis ingen modell finnes, eller verifiseringen feiler, brukes
//! `NullEyeAnalyzer`/`NullFaceAnalyzer` (aldri falske «ingen funn»). Appen viser
//! «ikke analysert» (`Unavailable`) til en modell er lagt inn og godkjent.

use fjell_core::model::{EyeAnalyzer, FaceAnalyzer, NullEyeAnalyzer, NullFaceAnalyzer};
use fjell_models::{ModelEyeAnalyzer, ModelFaceAnalyzer, OnnxFactory};
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// Definisjon av de to analysatorene som kan tas i bruk.
pub struct Analyzers {
    pub eye: Arc<dyn EyeAnalyzer>,
    pub face: Arc<dyn FaceAnalyzer>,
}

/// Laster analysatorer fra `<data_dir>/models/`. Ingen modell => Null (safe default).
/// Bare ansiktsmodellen (SFace) er obligatorisk for vei A; øyemodell er valgfri.
pub fn load_analyzers(data_dir: &Path) -> Analyzers {
    let models_dir = data_dir.join("models");
    let factory = OnnxFactory;

    // Ansiktsmodell: lastet med OnnxFactory (vei A, tract). Feiler lukket til Unavailable.
    let face: Arc<dyn FaceAnalyzer> = Arc::new(
        ModelFaceAnalyzer::from_manifest_path(&models_dir.join("face.json"), &factory),
    );
    // Øyemodell er valgfri: hvis ingen `eye.json`, Null (Unavailable).
    let eye_path = models_dir.join("eye.json");
    let eye: Arc<dyn EyeAnalyzer> = if eye_path.exists() {
        Arc::new(ModelEyeAnalyzer::from_manifest_path(&eye_path, &factory))
    } else {
        Arc::new(NullEyeAnalyzer)
    };

    Analyzers { eye, face }
}

/// Hjelper for tester: Null-analysatorer (ingen modeller).
pub fn null_analyzers() -> Analyzers {
    Analyzers {
        eye: Arc::new(NullEyeAnalyzer),
        face: Arc::new(NullFaceAnalyzer),
    }
}

/// Struktur for å inspisere hva som ble lastet (diagnostikk).
pub fn loaded_models(data_dir: &Path) -> Vec<String> {
    let models_dir = data_dir.join("models");
    let mut out = Vec::new();
    for name in ["face", "eye"] {
        let p = models_dir.join(format!("{name}.json"));
        if p.exists() {
            out.push(name.to_string());
        }
    }
    out
}

/// Aktiveringslogg for modeller (visning i Innstillinger).
pub fn model_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("models")
}
