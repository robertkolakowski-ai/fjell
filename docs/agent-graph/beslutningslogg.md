# Beslutningslogg — agentgrafen (Fjell)

Eier: **O** (orkestrator). Alle beslutninger som tas utenfor eksplicit plan-regel eller dokumentert beslutning,
logges her med datering, ansvarlig agent, plan-referanse og alternativ. Utfylles ved hver runde.

## 2026-12-05 — Runde 1

| # | Beslutning | Ansvarlig | Plan-referanse | Begrunnelse / alternativ |
|---|---|---|---|---|
| 1 | Lisenser for kode: **MIT** | O | FULLVERDIG-PLAN §1.3 | OSI-godkjent, ikke-kommersiell; SignPath Foundation krever OSI-lisens uten dobbel-kommersiell lisens. Alternativ: Apache-2.0. |
| 2 | Rust-verktøykasse unavailable i dette miljøet → **Rust-kjernarbeid queues** | O | AGENT-GRAF §4 | static.rust-lang.org og crates.io er sperret i sandkassen; ingen rustc/cargo. Kode som krever kompilering skrives kun når CI kan kjøre det — ingen usverifisert Rust i produksjonen. Queues på Windows/Linux-CI. |
| 3 | **Albumnavn**: MockBridge og UI fullverdig; **TauriBridge svarer `unsupported`** og UI viser generisk tekst til kjernen lever `list_albums` | U | SKJERMER.md del 9, AGENT-GRAF §4 | Kjernen/skallet har ingen album-kommando ennå (Rust, queuet). Safe default: UI viser ikke albumnavn, ingen feil, ingen «dømming». Rust-oppgave queuet i statuslogg. |
| 4 | Signeringstrinn i beta.yml **av som standard** (variabel-styrt) | R | FULLVERDIG-PLAN §10 | SignPath søknad er eier-oppgave; workflowen bygges nå så det bare slås på etter godkjenning. Fallback: usignert (plan-default). |
| 5 | **Ekte Windows-verifisering og ekte kalibrering** queues til eier leverer maskin/bilder | O | FULLVERDIG-PLAN §5, §7 | Krever eksterne ressurser; plan-defaults gjelder (windows-latest CI, dokumentasjon av gap). |
| 6 | **Flermapper-UI**: roots-strip med sti, primær-badge, cloudSync-badge (warn) og Fjern-knapp + bekreftelsesdialog (uten å slette filer); «Legg til mappe» delegerer til **rot-legging** når det allerede er >1 mappe, ellers erstatter primær | U | SKJERMER.md del 9, AGENT-GRAF §4 (plan-default) | Multi-roots API (`addLibraryRoot`/`removeLibraryRoot`) var allerede i kjernen; UI-tilfeldighet ble avklart per plan-default: ingen prosess-stopp, ingen velge-dialog. Primærmappen kan ikke fjernes (`root_is_primary`); fjerning bekreftes for sikkerhet (ingen fil-sletting). Albumnavn i regeleditor: valgfrie navn fra `listAlbums`, ellers generisk albumnummer (safe default). |
| 7 | **`list_albums` implementert i Rust-kjernen** (lager + shell + Tauri-kommando + frontend) — albumnavnet i regeleditoren blir ekte | U, K | SKJERMER.md del 9, FULLVERDIG-PLAN §4.2 | VPS-en har rustc/cargo (verifisert via `vps-setup.sh`), slik at den største queuede posten kan skrives og bygges utenfor sandkassen. Koden følger eksisterende mønstre i de samme filene; verifisering via `just check` på VPS-en. |
