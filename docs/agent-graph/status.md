# Statuslogg — agentgrafen (Fjell)

Eier: **O** (orkestrator). Opdateres ved hver fase-avslutning. Formatet har **ingen «stopp»-status**:
hver linje har alltid en handling eller en default-valg. Referanser: `docs/FULLVERDIG-PLAN.md`,
`docs/agent-graph/AGENT-GRAF.md`.

## Runde 1 — 2026-12-05 (kjøring startet)

| Fase | Status | Gjenstår / handling | Eier |
|---|---|---|---|
| N0 Konsolidering | **Gjennomført** | LICENSE (MIT), statuslogg, beslutningslogg, ikke-kommersiell dokumentlinje i README/VEIKART/RELEASE; CHANGELOG-innslag | O, Doc |
| N1 Windows-verifisering | **Queuet** | Krever Windows-maskin (referansemaskin eies av eier) — kjøres når maskin er tilgjengelig; gates G1 | W, T |
| N2 Sikkerhet & robusthet | **Queuet (Rust)** | Red team-funn og ytelse på store biblioteker er Rust-kjernarbeid; **verktøykassen mangler i dette miljøet** (ingen rustc/cargo, krates.io sperret). Kode skrives kun når CI-kjørbar; queuet med plan-default. **Viktig:** eier har en VPS — den fungerer som Rust-byggmaskin og selvtjent demo-vert (se `docs/DEPLOY-VPS.md`); når VPS-tilgang er gitt, blir den største queuede posten løst. | S, K |
| N3 AI-kvalitet | **Vei A integration i gang** | **Modellintegrasjon vei A levert i kode (ukompl. kompilert):** `fjell-models` med tract-runtime under `onnx`-feature (`OnnxFactory`, `TractSession`), adaptere for øye/ansikt, loader med BLAKE3-hash/lisenssjekk/40 MiB-grense; **shell-wiring** i `shell/src/models.rs` laster modeller fra `<app-data>/models/` med **safe default** (Null-analysatorer/Unavailable hvis ingen modell, aldri falske «ingen funn»). **YuNet-dekoding** levert som ren testbar logikk (`fjell-models/src/yunet.rs`: ankere, NMS, landemerker, skalering). Krysser Sage: SFace-justering, manifest-filer med hashes (§7.1, referanser i `models/`), `cargo deny`+`--locked`+`just third-party` på VPS, ekte kalibreringskorpus (eier bringer bilder) | C, M, K |
| N4 V1-fullføring & UI | **Gjennomført (del 2)** | **`list_albums` levert på alle lag:** lager (`Store::list_albums`, sortert etter id, testet) → shell (`Core::list_albums`/`Shell::list_albums`) → Tauri-kommando (`list_albums`, registrert i invoke_handler) → frontend (`TauriBridge.listAlbums` kall kommandoen, ikke `unsupported`). Albumnavnet i regeleditoren er nå ekte. Frontend: 483 tests / svelte-check 0 / WCAG AA green. Rust-delen krever kompilering — VPS-en har værktøjskassen | U, T, K |
| N5 Fullstendig UX & dokumentasjon | **Delvis startet** | Visuelle baselines (Playwright-skjermbilder, krever browser — ikke i sandkassen), polish-backlog-struktur opprettet (`docs/polish-backlog.md`, Q-funn fylles inn når referanse-apper er tilgjengelige), SECURITY.md, BETA.md-struktur, CHANGELOG/VEIKART/PERSONVERN/LISENSER på plass | D, B, Doc |
| N6 Distribusjon | **Delvis startet** | SignPath-trinn i beta.yml (av som standard, Plan-default), OPPDATERING.md oppdatert | R |

**Milepæl:** Alt som kan kjøres og verifiseres i dette miljøet er green; alt som kreves av eksterne ressurser
(Windows-maskin, ekte fotokorpus, SignPath-søknad) er queuet med plan-default og merkes tydelig i DoD.
