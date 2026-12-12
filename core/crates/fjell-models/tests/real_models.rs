//! Ende-til-ende mot de ekte modellene (YuNet 2026may + SFace fp32) med `tract`.
//! Ignorert som standard: modellfilene ligger ikke i repoet (docs/v1/MODELLER.md avsnitt 9).
//! Kjør: `FJELL_MODEL_DIR=<mappe med .onnx> FJELL_TEST_PPM=<bilde.ppm> cargo test -p fjell-models
//! --features onnx --release --test real_models -- --ignored --nocapture`
//! Manifest og hashene bygges her fra filene; bildet må være et P6-PPM (bilder forlater aldri enheten).
#![cfg(feature = "onnx")]

use fjell_core::model::{FaceAnalyzer, Thumb, ThumbFmt};
use fjell_models::session::onnx::OnnxFactory;
use fjell_models::{verify_bytes, ModelManifest, PipelineFaceAnalyzer};
use std::path::PathBuf;

fn manifest(
    name: &str,
    purpose: &str,
    file: &str,
    bytes: &[u8],
    shape: &str,
    out: &str,
    dim: usize,
) -> ModelManifest {
    let json = format!(
        r#"{{"name":"{name}","purpose":"{purpose}","version":"1","blake3":"{}","bytes":{},
"license":"{}","file":"{file}","input_shape":{shape},"output_shape":{out},"embedding_dim":{dim},
"thresholds":{{"face_min_quality":0.7}}}}"#,
        blake3::hash(bytes).to_hex(),
        bytes.len(),
        if purpose == "facedetect" {
            "MIT"
        } else {
            "Apache-2.0"
        },
    );
    ModelManifest::from_json(&json).unwrap()
}

fn read_ppm(p: &str) -> Thumb {
    let b = std::fs::read(p).unwrap();
    let mut it = b.splitn(4, |c| c.is_ascii_whitespace());
    assert_eq!(it.next().unwrap(), b"P6");
    let w: u32 = std::str::from_utf8(it.next().unwrap())
        .unwrap()
        .parse()
        .unwrap();
    let h: u32 = std::str::from_utf8(it.next().unwrap())
        .unwrap()
        .parse()
        .unwrap();
    let rest = it.next().unwrap();
    let data = &rest[rest.iter().position(|c| *c == b'\n').unwrap() + 1..];
    let mut rgba = Vec::with_capacity((w * h * 4) as usize);
    for px in data.chunks_exact(3) {
        rgba.extend_from_slice(&[px[0], px[1], px[2], 255]);
    }
    Thumb::new(w, h, ThumbFmt::Rgba8, rgba).unwrap()
}

#[test]
#[ignore = "trenger modellfiler og et testbilde (FJELL_MODEL_DIR, FJELL_TEST_PPM)"]
fn yunet_and_sface_find_and_embed_faces() {
    let dir = PathBuf::from(std::env::var("FJELL_MODEL_DIR").expect("FJELL_MODEL_DIR"));
    let det = std::fs::read(dir.join("face_detection_yunet_2026may.onnx")).unwrap();
    let emb = std::fs::read(dir.join("face_recognition_sface_2021dec.onnx")).unwrap();
    let d = verify_bytes(
        manifest(
            "yunet",
            "facedetect",
            "face_detection_yunet_2026may.onnx",
            &det,
            "[1,3,640,640]",
            "[1,0,1]",
            0,
        ),
        det,
    )
    .unwrap();
    let e = verify_bytes(
        manifest(
            "sface",
            "faceembed",
            "face_recognition_sface_2021dec.onnx",
            &emb,
            "[1,3,112,112]",
            "[1,128]",
            128,
        ),
        emb,
    )
    .unwrap();
    let a = PipelineFaceAnalyzer::from_verified(d, e, &OnnxFactory);
    assert_eq!(a.unavailable_reason(), None);
    let thumb = read_ppm(&std::env::var("FJELL_TEST_PPM").expect("FJELL_TEST_PPM"));
    let t = std::time::Instant::now();
    let faces = a.detect(&thumb).unwrap();
    println!("første kall (inkl. lasting av plan): {:?}", t.elapsed());
    let t = std::time::Instant::now();
    let faces2 = a.detect(&thumb).unwrap();
    println!("andre kall: {:?}, {} ansikter", t.elapsed(), faces2.len());
    assert_eq!(faces, faces2, "deterministisk");
    for f in &faces {
        println!(
            "boks {:?} kvalitet {:.3} norm {:.3}",
            f.bbox,
            f.quality,
            f.embedding.0.iter().map(|x| x * x).sum::<f32>().sqrt()
        );
        assert_eq!(f.embedding.0.len(), 128);
    }
    let n: usize = std::env::var("FJELL_EXPECT_FACES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1);
    assert_eq!(faces.len(), n);
    // Samme ansikt to ganger gir cosinus ≈ 1.
    if let [first, ..] = faces.as_slice() {
        let dot: f32 = first
            .embedding
            .0
            .iter()
            .zip(&faces2[0].embedding.0)
            .map(|(a, b)| a * b)
            .sum();
        assert!(dot > 0.999, "{dot}");
    }
}
