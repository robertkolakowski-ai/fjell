# Statuslogg — agentgrafen (Fjell)

Eier: **O** (orkestrator). Opdateres ved hver fase-avslutning. Formatet har **ingen «stopp»-status**:
hver linje har alltid en handling eller en default-valg. Referanser: `docs/FULLVERDIG-PLAN.md`,
`docs/agent-graph/AGENT-GRAF.md`.

## Runde 1 — 2026-12-05 (kjøring startet)

| Fase | Status | Gjenstår / handling | Eier |
|---|---|---|---|
| N0 Konsolidering | **Gjennomført** | LICENSE (MIT), statuslogg, beslutningslogg, ikke-kommersiell dokumentlinje i README/VEIKART/RELEASE; CHANGELOG-innslag | O, Doc |
| N1 Windows-verifisering | **Queuet** | Krever Windows-maskin (referansemaskin eies av eier) — kjøres når maskin er tilgjengelig; gates G1 | W, T |
| N2 Sikkerhet & robusthet | **Queuet (Rust, VPS)** | Red team-funn og ytelse på store biblioteker er Rust-kjernarbeid. **Sandkassen har ingen rustc/cargo** — all Rust-kode (inkl. N3-vei A) er **ukompl. kompilert** og må verifiseres på VPS (`cargo check`/`cargo test --features onnx`, `cargo deny`, `just third-party`). VPS-en (`vmi3756764`) er Rust-byggmaskin (`scripts/vps-setup.sh`, confirmed working). Plan-default: CI/Windows-kjørbar kode writes når verktøy er tilgjengelig; ingen usverifisert Rust i produksjonen | S, K |
| N3 AI-kvalitet | **Vei A integration levert i kode (ukompl. kompilert)** | **Modellintegrasjon vei A fullført i kode:** `fjell-models` med tract-runtime under `onnx`-feature (`OnnxFactory`, `TractSession`, `run_all`), adaptere for øye/ansikt, loader med BLAKE3-hash/lisenssjekk/40 MiB-grense; **shell-wiring** i `shell/src/models.rs` laster YuNet+SFace fra `<app-data>/models/` med **safe default** (Null/Unavailable hvis ingen modell, aldri falske «ingen funn»). **YuNet-dekoding** (`yunet.rs`: ankere, NMS, landemerker, skalering), **SFace-justering** (`sface.rs`: geometri), og **`FacePipeline`** (`adapters.rs`: YuNet→SFace i én FaceAnalyzer) er levert med tester. Manifest-referanser i `models/`. Krysser Sage: `cargo check/test --features onnx`, `cargo deny`, `just third-party` på VPS; ekte kalibreringskorpus (eier bringer bilder) | C, M, K |
| N4 V1-fullføring & UI | **Gjennomført (del 2)** | **`list_albums` levert på alle lag:** lager (`Store::list_albums`, sortert etter id, testet) → shell (`Core::list_albums`/`Shell::list_albums`) → Tauri-kommando (`list_albums`, registrert i invoke_handler) → frontend (`TauriBridge.listAlbums` kall kommandoen, ikke `unsupported`). Albumnavnet i regeleditoren er nå ekte. Frontend: 483 tests / svelte-check 0 / WCAG AA green. Rust-delen krever kompilering — VPS-en har værktøjskassen | U, T, K |
| N5 Fullstendig UX & dokumentasjon | **Delvis startet** | Visuelle baselines (Playwright-skjermbilder, krever browser — ikke i sandkassen), polish-backlog-struktur opprettet (`docs/polish-backlog.md`, Q-funn fylles inn når referanse-apper er tilgjengelige), SECURITY.md, BETA.md-struktur, CHANGELOG/VEIKART/PERSONVERN/LISENSER på plass | D, B, Doc |
| N6 Distribusjon | **Delvis startet** | beta.yml har **minisign-signering** (`TAURI_SIGNING_PRIVATE_KEY`) for oppdatering; SignPath-trinn planlegges men er eier-gated (søknad). Usignert er plan-fallback (workflowen bygges usignert uten nøkkel). OPPDATERING.md oppdatert. SignPath-søknad følger opp i parallell | R |

**Milepæl:** Alt som kan kjøres og verifiseres i dette miljøet er green; alt som kreves av eksterne ressurser
(Windows-maskin, ekte fotokorpus, SignPath-søknad) er queuet med plan-default og merkes tydelig i DoD.
