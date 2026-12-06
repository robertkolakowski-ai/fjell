# Installasjon av ansiktsmodeller (vei A)

Fjell laster ansiktsanalysemodeller lokalt fra `<app-data>/models/`. Ingen nettverk,
ingen nedlasting fra appen. Dette dokumentet forklarer hvordan modeller legges inn.

Se `docs/v1/MODELLER.md` for vei A-beslutningen (tract + YuNet + SFace) og hash/størrelse-tabellen i §7.1.

## Mappestruktur

```
<app-data>/models/
├── yunet.json          # manifest for YuNet (detektor)
├── yunet.onnx          # YuNet-modellen (ikke i git)
├── sface.json          # manifest for SFace (embedder)
├── sface.onnx          # SFace-modellen (ikke i git)
└── eye.json            # manifest for øyemodell (valgfri)
    eye.onnx
```

`<app-data>` er appens datamappe (Tauri: `appData`/`appLocalData` på hver plattform).
På Windows: `%APPDATA%\fjell\models\`. På Linux: `~/.local/share/fjell/models/`.

## Manifestformat

Each `*.json` er et `ModelManifest` (se `fjell-models/src/manifest.rs`):

```json
{
  "name": "yunet-2026may",
  "purpose": "face",
  "version": "1",
  "blake3": "226e749f6dba5390a1b1415d8177c54d2d74328824b111cdc4a136416c6de365",
  "bytes": 229738,
  "license": "MIT",
  "source_url": "https://github.com/opencv/opencv_zoo/...",
  "file": "yunet.onnx",
  "input_shape": [1, 3, 0, 0],
  "output_shape": [0],
  "embedding_dim": 0,
  "input_mean": 0.0,
  "input_std": 1.0,
  "thresholds": { "face_min_quality": 0.6 }
}
```

- `blake3`: BLAKE3-hash av modellfilen, 64 små hex-tegn. Beregnes med `blake3`-verktøyet.
- `bytes`: Filstørrelse i byte ( må matche faktisk størrelse).
- `license`: SPDX-id; må være på tillatt-listen i `fjell-models` (Apache-2.0, MIT, BSD-2/3, 0BSD, CC0-1.0).
- `file`: Filnavn ved siden av manifestet (ingen stier).
- `input_shape`: `[1, kanaler, H, W]`; `[1,3,0,0]` betyr dynamisk (YuNet 2026may).
- `embedding_dim`: > 0 for embedding-modeller (SFace), 0 for detektor (YuNet).

## Oppsett (vei A)

1. Last ned YuNet 2026may og SFace fp32 2021dec fra OpenCV Zoo:
   ```bash
   mkdir -p "$APPDATA/fjell/models"
   curl -fsSL -o "$APPDATA/fjell/models/yunet.onnx" \
     "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2026may.onnx"
   curl -fsSL -o "$APPDATA/fjell/models/sface.onnx" \
     "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx"
   ```
2. Beregn BLAKE3-hash for hver:
   ```bash
   blake3 "$APPDATA/fjell/models/yunet.onnx"   # → blake3-felt
   blake3 "$APPDATA/fjell/models/sface.onnx"
   ```
3. Skriv `yunet.json` og `sface.json` med hash, størrelse, lisens og former fra §7.1.
4. Start appen. Ansiktsanalyse aktiviseres automatisk (YuNet + SFace).

Referansemanifest for begge finnes i `models/` i repoet (`yunet.json`, `sface.json`).
Modellfilene selv er ikke i git — lastes separat og verifiseres lokalt.

## Safe default

- **Ingen `yunet.json` eller `sface.json`** ⇒ `NullFaceAnalyzer` (Unavailable, «ikke analysert»).
  Aldri falske «ingen funn».
- ** feil hash/størrelse/lisens** ⇒ Unavailable med的具体 feilmelding (aldri kjøring).
- **Øyemodell** er valgfri: ingen `eye.json` ⇒ `NullEyeAnalyzer` (Unavailable).

## Verifisering (VPS / CI)

Etter at modeller er lagt inn, må Rust-koden kompilere og testes:

```bash
cargo check --features onnx --manifest-path core/Cargo.toml
cargo test --features onnx --manifest-path core/Cargo.toml
cargo deny check --manifest-path core/Cargo.toml
just third-party
```

Sandkassen har ingen rustc/cargo — alt Rust-arbeid kjøres på VPS-en (`scripts/vps-setup.sh`).
