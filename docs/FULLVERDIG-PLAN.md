# Fjell: Fullverdig plan for ferdig, gratis og ikke-kommersiell app

**Status:** Plan (2026-12-05). Bindende forarbeid: `docs/mvp/MVP-PLAN.md` (del 4b/4c), `docs/mvp/PLAN-M9.md`, `docs/v1/V1-PLAN.md`, `docs/v1/MODELLER.md`, `docs/VEIKART.md`, `CLAUDE.md`. Denne planen endrer ikke de dokumentene, den samler og prioriterer det som gjenstår og setter rammebetingelsene **gratis** og **ikke-kommersiell**.

**Mål:** Fjell som et fullverdig, ferdig produsert Windows-app — kjerne, grensesnitt, sikkerhet, testing, distribusjon og vedlikehold — uten at noe koster penger, og uten at det blir et kommersiell produkt.

---

## 1. Rammebetingelser (harde grenser)

| # | Betingelse | Konsekvens i planen |
|---|---|---|
| 1 | **Ingen kostnad** (kr 0, $0) | Ingen betalte certificater, ingen betalte tjenester, ingen betalte modeller. Alt infra må være fritt: GitHub Actions, GitHub Releases, NSIS, WebView2-bootstrapper, gratis kodesignering (Se §10). |
| 2 | **Ikke kommersielt** | Ingen betalingsvegger, betalingsautomasjon, telemetri for inntekt, oppgraderingskjøp eller annonser i produktet. Appen distribueres fritt. |
| 3 | **Ikke-kommersiell lisens for kode** | Gjenværende programmeringskode under en OSI-godkjent, ikke-kommersiell vennlig lisens (forslag: **MIT**, alternativ Apache-2.0). Innerhalb MIT er det ingen kopibegrensninger; SignPath Foundation krever en OSI-lisens uten kommersiell dobbellisens (se §10). |
| 4 | **Modeller med permissive lisenser** | Kun MIT / Apache-2.0 / BSD / 0BSD / CC0 for vekter, og treningsdatavilkår som eieren kan ta i voksen alder (jf. `docs/v1/MODELLER.md` avsnitt 7). Ingen modeller som krever betaling eller ikke-kommersiell-begrensede vekter. |
| 5 | **On-device** (CLAUDE.md, ufravikelig) | Ingen bilder, stier, filnavn eller embeddings forlater maskinen i standardmodus. Ingen telemetri. Ingen eksterne CDN-er eller fonter. Den eneste nettverkskall er oppdateringssjekken (brukerstyrt; sjekken ved oppstart er på som standard og kan slås av). |
| 6 | **Trygg sletting** (CLAUDE.md, ufravikelig) | Ingen hard sletting uten eksplisitt varsel og bekreftelse. Alt kan angres. Originalfiler endres aldri (innhold). Bare `Confirmed`/`PurgeTicket`/`PermanentAck`-veier. Ingen test svekkes uten begrunnelse. |
| 7 | **Verifisert på Windows** | En «ferdig» app er ikke ferdig før M9-punktene (Windows-kjøring, Papirkurv, skjermleser, ytelse, installasjon) er kryss av med ekte data. Linux-måling alene er ikke nok. |

**Ut av omfanget** (kommersielt/V2+ og utsettes, ikke kuttes på sikkerhet): mobil (iPhone/Android), cloud-synk, Lightroom/Capture One-eksport, familiedeling, betalte versjoner. V2-plan kan ta over etter 1.0.

---

## 2. Statustaking: hva som finnes, hva som mangler

**Bygget og på `main` (268e7b6, 2026-11-22):** Rust-kjernen (fjell-core, fjell-fs, fjell-cli, fjell-models, fjell-ffi), Tauri-skallet, Svelte 5-frontend med Hjem, Gjennomgang, Gruppe, Kortmodus, Papirkurv, Onboarding, Innstillinger; V1-kontrakter og skjermer mot MockBridge (dashboard, serier, personer, regler, beskyttelse, sensitivitet); flere mapper og formater i kjernen; miniatyr-støtte; skymappe-advarsel; regelmotor; lagringsdashboard; V2 designtokens; oppdateringsmekanisme (minisign); CI for kjernekrok, desktop, e2e, i18n, layers, deny; NSIS-beta-workflow. Testverifisering: 239–252 kjernetester, 481 frontend-tester (verifisert grønt lokalt 2026-12-05), svelte-check 0 feil, Playwright+axe grønt på Linux/Chromium.

**Gjenstår (ut fra MVP-PLAN del 4c «MVP-restanse», M9 og V1-rest):**

| Tema | Gjenstår | Dokument |
|---|---|---|
| Windows-verifisering | `fjell-fs`/`tests/windows.rs`, `tauri build`, NSIS-røyktest, ekte Papirkurv-kontroll | M9 A1–A3, MVP-restanse 1–3 |
| Skjermlesere og tilgjengelighet | Narrator, NVDA, ekte Windows-skalering, høykontrast (emulert i Chrome såvidt) | M9 A9, BETA.md (uutfylt) |
| Ytelse på ekte maskin | 10 000 bilder < 10 min, dekodetid (WIC), kald oppstart < 1,5 s, RSS-topp, handling p95 i ekte Tauri | M9 A7, MVP-restanse 5 |
| AI-kvalitet | Ekte kalibrering av uskarphet/visual duplikater; recall 0,891 (< 0,90); fryse `ALGO_VER = 1` | M9 A8, MVP-restanse 6–7 |
| Modellintegrasjon | Kjøremotor (`tract`, vei A), YuNet+SFace-omformere, manifest, installasjonsløft, øyemodell ennå ikke valgt | MODELLER.md §7.6, §9 |
| Sikkerhet | Red team-funn F1, F3, F4, F5, RT-01..06 åpen; WIC/symlink-kappløp; ytelse på 50 000+ rader (overlapp full fase, RSS over budsjett) | redteam/SAMMENLIGNING.md, MVP-restanse 20–21 |
| UI-kobling | `listAlbums` mangler; V1-skjermer integrasjonstest mot ekte skal; mappevelger-plugin; ekte pause; miniatyrer i Papirkurv | SKJERMER.md del 9, MVP-restanse 10 |
| Dokumentasjon og proces | BETA.md-avkrysning, WINDOWS-TEST.md, brukbarhetstest, juridiske tekster, signeringsbeslutning, VEIKART-oppdatering | BETA.md, WINDOWS-TEST.md |

---

## 3. Målbilde: hva «ferdig app» betyr

En app anses som **ferdig** når alle akseptkriterier i §13 er oppfylt:

1. **Funksjonelt komplett**: MVP + V1-funksjonene fungerer i den ekte Windows-appen, ikke bare i mock/CLI.
2. **Trygt**: ingen åpne høye/middels sikkerhetsfunn; sikkerhetskrokene er dekket av tester som kjører i CI på Windows.
3. **Verifisert**: M9 A1–A12 kryss av; BETA.md utfylt; ytelse på referansemaskin innenfor budsjettene.
4. **Distribuert**: fri installasjonspakke (signet via SignPath Foundation eller dokumentert usignert), med selvoppdatering og fri versjonshåndtering.
5. **Dokumentert og vedlikeholdbar**: README, BETA, PERSONVERN, juridiske tekster, RELEASE-prosedyre, SECURITY-policy; `just check`/`just desktop-check`/`just i18n`/`just third-party-check` grønne på CI.

---

## 4. Fase 0 — Konsolidering og beslutninger (ca. 1 uke)

**Formål:** Rense opp, avklare de siste beslutten som sperrer, og sette rammen for resten.

**Opgaver:**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 0.1 | Avklar **lisens for koden** (MIT foreslatt). Legg til `LICENSE`, oppdater README og `docs/juridisk/`. | `LICENSE` eksisterende; README viser lisens; SignPath-søknadsmateriale (§10) matcher. |
| 0.2 | Sjekk at alt som er bygget i arbeidstre (M12 miniatyrer, M16 flere mapper, skyadvarsel, språk i skal, kalibreringsverktøy, robusthetsmodul) er **sammenslått og grønn på `main`**; legg til de resterende forbedringer i koden der dokumentet forutsetter det. | `git status` ren på `main`; `just check` + `just desktop-check` grønne; CHANGELOG oppdatert. |
| 0.3 | Avklar **referansemaskin**: egen Windows 11-maskin (mellomklasse, lokal SSD) + Windows 10 22H2 VM. Ingen kostnad (eget utstyr). Dokumenter build-nummer, WebView2-versjon. | `docs/BETA.md` §0 utfylt med referansemaskin-oppføring. |
| 0.4 | Avklar **oppdateringsmekanisme**: behold minisign-basert oppdatering fra GitHub Release «beta» (gratis, brukerstyrt, ingen auto-installasjon). SignPath-signing påvirker oppdateringsfilene (se §10). | `docs/OPPDATERING.md` oppdatert med den endelige flyten. |
| 0.5 | Fjern/erstat de **kommersielle referansene** i dokumentasjon: prislister i `RELEASE.md`, «Pro/Familie»-skisser i VEIKART. Dokumenter at appen er gratis og ikke-kommersiell. | Ingen pris- eller betalingstekst i brukervendt dokumentasjon; VEIKART oppdatert med «gratis, ikke-kommersiell». |
| 0.6 | Gjennomgang av åpne spørsmål 5–17 i MVP-PLAN del 6 med disse rammebetingelsene; dokument beslutninger. | Beslutningslogg i `docs/FULLVERDIG-BESPORSELSER.md`. |

**DoD fase 0:** `main` grønn, lisens og dokumentasjon imøtekommer ikke-kommersiell linje, ingen åpne beslutninger som sperrer M9.

---

## 5. Fase 1 — M9: Windows-verifisering (ca. 3–4 uker)

**Formål:** Gjøre det som er bygget og testet på Linux til et kjørerverdig Windows-produkt. Dette er den største og viktigste fasen.

**Opgaver (fra PLAN-M9 A1–A12):**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 1.1 | `fjell-fs` + `tests/windows.rs` grønne på `windows-latest`: Papirkurv (IFileOperation), lange stier, UNC, stasjoner, karantene T25–T28 | CI grønn; testrapport lagt til. |
| 1.2 | `fjell-desktop` (Tauri-lim) kompileres og kjøres: `tauri dev`/`tauri build`, CSP `connect-src 'self'` vernet, HMR-devCSP satt | `cargo check` for fjell-desktop grønn i CI; ekte vinduet starter på Windows. |
| 1.3 | NSIS-installasjonsprogram: stille installasjon, start, avinstallering (røyktest); norsk NSIS-språk sjekket; WebView2-bootstrapper fungerer | Installasjonsprogram installerer og starter på Windows 10 og 11 uten admin; norsk tekst viser i installasjonsprogrammet. |
| 1.4 | **Ekte Papirkurv-kontroll**: 3 filer sendt til «Tøm» finnes faktisk i Windows Papirkurv, og permanent sletting krever eget valg + bekreftelse | Manuell kontroll på referansemaskin, logg i WINDOWS-TEST.md. |
| 1.5 | Koble `with_known_ids` og `thumbcache` i skallet, med test | Skalltester grønne på Windows-CI. |
| 1.6 | Ytelsesmåling på referansemaskin: 10 000 bilder < 10 min, skanning, inkrementell, kald oppstart < 1,5 s, handling p95 < 100 ms i ekte Tauri, RSS-topp rapportert | `just bench` + Playwright som CI-jobb (`nightly.yml`); tall dokumentert i `docs/mvp/YTELSE.md`. |
| 1.7 | Playwright-e2e fullt koblet på CI (`nightly`) | Playwright grønn på Windows-CI; skjermbildespecer på `SHOTS=1`. |
| 1.8 | Narrator + NVDA manual avkrysning (BETA.md N1–N13 / V1–V13), skalering 100–200 %, høykontrast | BETA.md-tabeller kryss av og utfylt (ekte Windows, ikke emulering). |
| 1.9 | **Kalibreringsverktøy mot ekte korpus** (se Fase 3), `ALGO_VER = 1` frys, reindeksering av eldre indekser | Test som fryser algoritmeversjon; migreringstest grønn. |
| 1.10 | Skymapper (iCloud/OneDrive/Dropbox) test mot ekte synkmappe: skann/forslag virker, Papirkurv-flytting blokkert, plassholdere hoppes over | Ekte test logget; kjent begrensning (navnebasert sperring) dokumentert i BETA.md. |
| 1.11 | Brukbarhetstest: 5 deltakere (venner/familie, ingen kostnad), onboarding ≤ 60 s | `docs/brukbarhetstest/` utfylt med resultat og Actions. |
| 1.12 | **Signeringsbeslutning** (Se §10): søknad til SignPath Foundation, eller bestemme å være usignert med dokumentert SmartScreen-behandlelse. | Beslutning loggført; installasjonsvei dokumentert. |

**DoD fase 1:** Alt over er målt/krysset av på ekte Windows. MVP er definisjonmessig ferdig etter dette.

---

## 6. Fase 2 — Sikkerhet og robusthet (ca. 2–3 uker, parallelt med 1)

**Formål:** Lukke de åpne sikkerhetsfunnene og ytelsesproblemene som er dokumentert, men ikke ryddet.

**Opgaver:**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 2.1 | **Red team-restfunn** (SAMMENLIGNING.md): F1 (navnekolisjon ved gjenoppretting), F3/RT-03 (manifest-validering `..`), F4 (angre av Gjenopprett), F5 (symlink skysperring), RT-01/02 (dobbel/gjenbrukt id), RT-04 (symlenker), RT-05 (db-vern), RT-06 (overflow). Rettet i produksjon, nye tester, **fjern `#[ignore]`** når bugg er rækt. | Alle reprodusenter (bortsett fra RT-07 hvis Windows-spesifikt, da i fase 1) enten grønne som reprodusenter eller rækt med test. Ingen åpne høye funn. |
| 2.2 | **Kappløp i Tøm/gjenopprett/angre**: atomisk tilstandssjekk (lås mot restore) i skal/kjerne; verifiseres i `fjell-shell` (ikke bare CLI) | Skalltester dekker kappløp-scenarioer. |
| 2.3 | **Ytelse store biblioteker**: full fase overlappelig på 50 000+ rader, topp RSS over budsjett (150 MB) — profil, finjuster (kompleksitetstest), måle i release | `fjell-cli perf` grønn på 50 000 og 100 000 rader med RSS under budsjett; dokumentasjon i YTELSE-STORT.md. |
| 2.4 | **HEIC/RAW via WIC**: ekte filer på Windows; manglende kodek gir `Unavailable` (aldri feil); uvislighet i dekodetid opp mot ytelsesbudsjettet | WIC-dekodere test med ekte HEIC/RAW; UI viser riktig `unavailable`-melding. |
| 2.5 | **Stands-sikkerhet**: frakoblet rot = `Unavailable` ≠ `Corrupt`; lang sti uten 8.3-navn håndteres (hopp over / åpne i Utforsker, aldri auto-slette) | Tester grønne på Windows-CI; UI-vegger i MockBridge + e2e speiler. |
| 2.6 | **Robusthetsmodulen** (`BACKUP.md`, `DIAGNOSE.md`, `INDEKSERING.md`): indeksbackup, trygg modus «Bygg på nytt», diagnoserapport, pause/prioritet/batteri — koblet fullt i skal og UI, ikke bare kjernen | E2E-tester for backup/gjenoppretting-flyt grønne; pausetest på ekte skanning. |
| 2.7 | **Personvern- og nettverksvern**: `nonet.test.ts` + e2e + Tauri-capabilities/CSP på Windows; oppdateringssjekken er den eneste nettverkskallen (brukerstyrt) | Verifisert på Windows-CI; CSP/ capabilities avklart i installert app. |

**DoD fase 2:** Ingen åpne sikkerhetsfunn med høy/middels alvorlighet; ytelsesbudsjett for store biblioteker holdt; robusthetsmodulen i bruk i den ekte appen.

---

## 7. Fase 3 — AI-kvalitet: ekte kalibrering og modellintegrasjon (ca. 3–4 uker)

**Formål:** Gjøre analysen god nok på ekte data, og ta valgte modellen i bruk på en måte som holder sikkerhets- og ytelsesreglene.

**Opgaver:**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 3.1 | **Ekte kalibreringskorpus**: 200–400 ekte bilder (kan tas med eget kamera, ikke kommersiell); etiketter for uskarphet, visuelle duplikater, skjermbilder. Lagres utenfor repoet (bare manifest sjekkes inn). | `core/testdata/real/` med manifest; datasett-eieravtale/notat i docs. |
| 3.2 | **Kalibrer med `fjell-cli calibrate`**: finjuster terskler for uskarphet og visuelle duplikater; recall for visuelle duplikater ≥ 0,90 på ekte korpus ( MVP-restanse 6). Dokumenter presisjon/recall per type. | `KALIBRERING.md`/`KALIBRERING-V1.md` oppdatert med ekte tall; recall-mål oppfylt. |
| 3.3 | **Frys `ALGO_VER = 1`** og reindeksering for eldre indekser (MVP-restanse 7). | Test for frys + migrering grønn; `ALGO_VER` dokumentert som frosset. |
| 3.4 | **Modellintegrasjon (vei A, MODELLER.md §9):** `tract`-motor bak feature `onnx`; YuNet 2026may (detektor, MIT, 0,23 MB) og SFace fp32 (embedding, Apache-2.0, 38,7 MB) med per-modell-omformere (NMS, ansiktsjustering), manifest med BLAKE3/størrelse/lisens, installasjonsløype for `models/`. | `cargo deny` + `--locked` + `just third-party` grønne; on-device-test: ingen nett under analyse; feilende modell gir `Unavailable` (aldri «ingen funn»). |
| 3.5 | **Øyemodell**: verifiser en kandidat (YuNet-landemerker + EAR-estimat, eller liten ONNX-klassifikator med permissiv lisens). Hvis ingen verifiseres innenfor de rammebetingelsene: appen viser **«ikke analysert»** (`Unavailable`) og funksjonen blir utsatt — **ingen falske «lukket øyne»**. | Beslutning + (evt.) modell i `models/eye/`; tester på ekte bilder med fokus på å unngå falske «lukket». |
| 3.6 | **Ytelse for analyse**: ansiktsanalyse på 512–640 px (ikke 256 px, MODELLER.md §7.4), bakgrunnskjøring, lazy loading, ikke i brukerhandling. | p95 i ekte appen under 100 ms for brukerhandlinger; analysetid dokumentert. |
| 3.7 | **ALGO_VER/embedding-versjon**: øk fingeravtrykk når embedding-rommet endrer seg; migrering for gamle ansiktsindeker. | Test for versjon-bytte og reindeksering av ansiktsindeks. |

**DoD fase 3:** Recall-mål oppfylt på ekte data; modell innarbeidet, verifisert, lisens- og personverngodkjent; ansiktsindeksen kan kjøres på ekte data med fritt valg (av som standard).

---

## 8. Fase 4 — V1-fullføring og UI-kobling (ca. 2–3 uker)

**Formål:** Koble V1-funksjonene fullt ut i den ekte appen og lukke de siste UI-hullene.

**Opgaver:**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 4.1 | **V1-skjermer i ekte skal**: DashboardPanel, SeriesCompare, People, Rules, SettingsProtections/Sensitivity/Faces mot `TauriBridge` (ikke MockBridge). Konformitetsfixture mot både kjerne og mock. | Vitest + e2e (`v1-skjermer.spec.ts`) grønne mot ekte skal; ingen `placeholder.todo` igjen. |
| 4.2 | **`listAlbums`** (SKJERMER del 9): implementer i skal/kjerne; «i album»-tekst i regelbyggeren vises ordentlig. | Test for album-liste og regel-visning grønn. |
| 4.3 | **Flere mapper i UI**: mappevelger-plugin (Tauri dialog), add/remove/flere røtter i Hjem og Innstillinger; skysperre per rot; «Tøm» per rot. | E2E for flere mapper; MockBridge og skal har samme semantikk. |
| 4.4 | **Ekte pause**: pause/resume skanning i skal (ikke bare avbryt+start); prioritet og batteri-håndtering på Windows. | Test på ekte skanning; UI-status viser pause. |
| 4.5 | **Miniatyr i Papirkurv**: thumbnails for karantenerader; feilkoder (`unavailable`, `corrupt`, `not_found`) forklart. | E2E for Papirkurv med miniatyrer; handling p95 < 100 ms. |
| 4.6 | **Språk i skal**: `get_language`/`set_language` i Tauri-lim fullt vernet (ikke bare shell); språk velges i Innstillinger og er lagret i skallet. | Test på ekte app; flyt nb ↔ en uten halvoversettelse (N12/V12). |
| 4.7 | **Onboarding & hjelp**: onboarding ≤ 60 s målt; F1-hjelp oppdatert for nye skjermtyper; hjelpesystem med nettbasert innhold localhost (ingen CDN). | Brukbarhetstest kryss av; ingen nettverks- eller CDN-henvisninger. |

**DoD fase 4:** Alt i V1 fungerer i den ekte appen med samme semantikk som kjernen og mocken; ingen UI-hull som er registrert som åpne.

---

## 9. Fase 5 — Fullstendig UX, dokumentasjon og utgivelse (ca. 2 uker)

**Formål:** Løse det som bare mennesker kan sjekke, og gjøre utgivelsen safe og dokumentert.

| # | Opgave | Akseptkriterium |
|---|---|---|
| 5.1 | **BETA.md fullt utfylt** (Narrator, NVDA, skalering, høykontrast, installasjon, ytelse) — ekte Windows, med logg. | Alle felt utfylt med OK/Feil + dato + tester. |
| 5.2 | **WINDOWS-TEST.md** (30 rader) utført og kryss av. | Dokument utfylt. |
| 5.3 | **Brukbarhetstest** (5 deltakere) utført; funn implementert eller vurdert. | `docs/brukbarhetstest/` utfylt. |
| 5.4 | **Dokumentasjon**: README (gratis, ikke-kommersiell), PERSONVERN, juridiske tekster (`docs/juridisk/`), SECURITY.md, RELEASE-PROSEDYRE oppdatert for SignPath/usignert linje. | All tekst konsistent med rammebetingelsene; ingen pris/betalingshenvisninger. |
| 5.5 | **CHANGELOG** for 1.0 med alle brukervendte endringer. | Keep-a-Changelog-format, semver `1.0.0`. |
| 5.6 | **`VEIKART.md`** oppdatert: MVP/V1 status, suksessmål (unntatt kommersielle), risikoregister. | Oppdatert og konsistent med status. |

**DoD fase 5:** Dokumentasjon i ferdigstilt tilstand for offentlig utgivelse; ingen åpne manuelle avkrysningspunkter.

---

## 10. Fase 6 — Distribusjon uten kostnad: signering og oppdatering

**Formål:** Gjøre det mulig å installere appen uten å betale, uten å miste tillitsvinduet.

**Realiteter (verifisert 2026-12-05):**

| Route | Kostnad | Resultat | Vurdering |
|---|---|---|---|
| **SignPath Foundation** | **$0** | Fri, OV-nivå kodesignering for åpne kildekode-prosjekter som oppfyller vilkårene; utgivernavn som vises er «SignPath Foundation». | **Primærvalg.** Vilkår: OSI-lisens uten kommersiell dobbellisens, offentlig repo, vedlikeholdt med utgivelser bygget av CI, ingen proprietær kode, MFA på involverte kontoer, offentliggjort code signing policy. Søknad gjøres av eieren på signpath.org; integration via GitHub Action (`signpath/github-action-submit-signing-request`). |
| Usignert NSIS | $0 | SmartScreen-varsel («Windows beskyttet PC-en din») med «Mer info → Utfør likevel». | **Fallback.** Dokumenteres tydelig i README/installasjonsvei. Tillitsmessig svakere, men fullt fungerende. |
| Azure Artifact Signing | $9,99/mnd | Vanlig kodesignering, utgiver = verifiserbarorganisasjon. | **Utludert** — bryter «ingen kostnad». |
| OV/EV-sertifikat fra CA | $130–$400+/år | Tradisjonell signing. | **Utlutet** — bryter «ingen kostnad». |
| Microsoft Store (MSIX) | $0 signing, men Store-gjennomgang, MSIX-pakke og broad file access-komplikasjoner for en filflyt-app | Utenlandske begrensninger og gennemsyn. | **Valgfritt langtidsalternativ**, ikke i 1.0-plan. NSIS+SignPath er enklere og passer denne appen (filflyt, UNC, eksterne disker). |

**Oppgaver:**

| # | Opgave | Akseptkriterium |
|---|---|---|
| 6.1 | Søke SignPath Foundation; oppfylle vilkår (LICENSE, code signing policy i README, MFA, offentlig policy-side). | Søknad sendt; policy-side publisert. |
| 6.2 | release/beta workflow: build → unsigned artifact → SignPath-signing (GitHub Action) → signert installasjonsprogram + sjekksummer + minisign-oppdateringsfil basert på de signerte filene. | Utgivelser produseres signert; oppdateringsmekanismen fungerer med signerte filer. |
| 6.3 | Hvis SignPath avvises: behold usignert workflow + dokument SmartScreen-behandlelse i README og installasjonsguide. | Beslutning og dokumentation i stand. |
| 6.4 | Versjonering: SemVer `1.0.0`, én kilde (`tools/set-version.mjs`), `ALGO_VER` og modellversjoner rapportert i utgivelsesnotat | `docs/RELEASE.md` prosedyre fulgt; release-notat publisert. |

**DoD fase 6:** Første offentlig utgivelse (beta → 1.0) lastet ned og installert av eksterne testere; oppdatering fungerer; signeringsstatus dokumentert.

---

## 11. Tidslinje og ressursfordeling

**Anslag totalt: 12–16 uker** med 1–2 aktive utviklere/agenter, etter at alt grunnarbeid (M0–M8, V1-kontrakt) er bygget. Ingen ekstern kostnad.

| Fase | Tidsrom | Forutsetning | Avhenger av |
|---|---|---|---|
| 0 Konsolidering | uke 1 | — | — |
| 1 M9 Windows-verifisering | uke 2–6 | Windows-maskin tilgjengelig | fase 0 |
| 2 Sikkerhet & robusthet | uke 3–5 (parallelt) | — | fase 0 |
| 3 AI-kvalitet & modell | uke 4–8 (parallelt) | ekte kalibreringskorpus | fase 0 |
| 4 V1-fullføring | uke 7–9 | fase 1 (skall kobles) | fase 1 |
| 5 Dokumentasjon & brukertest | uke 9–10 | fase 1, 2, 3, 4 | — |
| 6 Distribusjon & utgivelse | uke 11–12+ | SignPath-beslutning | fase 1, 5 |

**Parallellisering:** fase 2 og 3 kan løpe parallelt med fase 1; fase 4 starter når skallen er koblet (del av fase 1). Kritisk sti: fase 0 → 1 → 4 → 5 → 6. Referansemaskin og kalibreringsbilder er de to ytelsesbelastningene som avgjør reelt tempo — begge er «kjøpes» med eget utstyr og eget kamera, ikke med penger.

---

## 12. Budsjett: alt $0

| Post | kostnad | Begrensning / omtale |
|---|---|---|
| CI (GitHub Actions) | $0 | Frikår for offentlige repoer; windows-/linux-jobber innenfor minuttgrensene. `nightly`-jobber kan bli mange, hold dem målrettet. |
| Distribusjon (GitHub Releases) | $0 | Gratis utlastingsvolum for offentlige repoer. |
| Installasjonsprogram (NSIS + WebView2 bootstrapper) | $0 | Begge fritt. |
| Kodesignering | $0 | SignPath Foundation (søknad), evt. usignert + dokumentert. |
| Kjøremotor | $0 | `tract` (ren Rust, MIT/Apache-2.0), ingen DLL-nedlasting. |
| Modeller | $0 | YuNet MIT, SFace Apache-2.0; begge fritt å distribuere. |
| Referansemaskin | $0 | Eget utstyr (Windows 11 + Windows 10 VM). |
| Testpersoner (brukbarhet, 5 stk) | $0 | Venner/familie. |
| Kalibreringsbilder | $0 | Eget kamera, egne bilder. |
| Ingen | — | Ingen server, ingen domener, ingen betalingsautomasjon, ingen annonser. |

**Kostnadstotal: $0.** Den eneste «kostnaden» er egen innsats, eget utstyr og en søknad om gratis kodesignering.

---

## 13. Akseptkriterier for «ferdig app»

En app er **ferdig** bare når alt under er oppfylt:

1. `just check`, `just desktop-check`, `just i18n`, `just third-party-check` grønne i **Windows-CI** og Linux-CI.
2. M9 A1–A12 utført og kryss av (Windows-kjøring, installasjon, Papirkurv, ytelse, skjermleser).
3. BETA.md, WINDOWS-TEST.md og brukbarhetstest utfylt med ekte resultater.
4. Ingen åpne høye/middels sikkerhetsfunn (red team-liste lukket).
5. Ytelse på referansemaskin innenfor budsjett: 10 000 bilder < 10 min, kald oppstart < 1,5 s, handling p95 < 100 ms, RSS under budsjett.
6. Visuell recall ≥ 0,90 på ekte kalibreringskorpus; `ALGO_VER = 1` frosset.
7. Modell innarbeidet (YuNet/SFace/tract eller øyemodell) med verifisert lisens; ansiktsindeks av som standard, ingen nett under analyse.
8. V1-skjermer fungerer i ekte skal; ingen UI-hull som er registrert åpne.
9. Utgivelsesinstallasjonsprogram (signet via SignPath eller dokumentert usignert) publisert, med sjekksummer og selvoppdatering.
10. Dokumentasjon (README, PERSONVERN, juridiske tekster, BETA, CHANGELOG) i ferdigstilt tilstand for offentlig utgivelse; ingen kommersiell tekst.

---

## 14. Risikoregister

| Risiko | Sannsynlighet | Impakt | Tiltak |
|---|---|---|---|
| Windows-verifisering afslutter på uforutsette feil (Papirkurv, WebView2, UNC) | Mellom | Høy | Tidligere testing i fase 1; uavhengig kontroll av Papirkurv; behold karantene-fallback. |
| SignPath Foundation avviser eller trekker signing | Lav–mellom | Mellom | Usignert fallback med dokumentert SmartScreen-behandlelse; minisign beskytter oppdateringer enten. |
| Ekte kalibrering viser recall < 0,90 uten at parametere kan fikses uten falske positiver | Mellom | Høy | Hold terskler konservativ; dokument gap; kutt ikke sikkerhetsfunksjoner for å oppnå recall. |
| Øyemodell ikke verifiseres under $0-vilkår | Mellom | Lav–mellom | Utsett funksjonen som «ikke analysert» (Unavailable) – appen dømmer ikke. |
| Ytelse på store biblioteker forverres av modellintegrasjon | Lav | Mellom | Analyse i bakgrunn, lazy loading, budsjetttest i CI (`just bench`). |
| SmartScreen-varsel svekker tiltro til en ukjent, gratis app | Høy (usignert) / Lav (SignPath) | Mellom | Forklar tydelig; be om manuell bekreftelse; bygge omdømme med konsistente signerte utgivelser. |
| Vedlikeholdssvakhet etter «ferdig»-status | Mellom | Mellom | SECURITY.md, CI-vern, issue-policy, dokumentert release-prosess (§5.4). |

---

## 15. Oppfølging og vedlikehold

- **Fremdriftsmåling:** ukentlig status: hvilke fase-oppgaver er kryss av; `MVP-PLAN.md` 4b/4c og denne planen oppdatert.
- **Vedlikeholdsfase etter 1.0:** sikkerhetspatcher, modellversjonshåndtering, Windows-oppdateringer (WebView2), issue-håndtering via `SECURITY.md`-policy, årlige BETA.md-gjentak.
- **Ikke-kommersiell vakt:** alle endringer som ville ført til betalte funksjoner eller nettverkskall utover oppdateringssjekken, krever eksplisitt beslutning og dokumentasjon.

**Dokumentstyring:** denne planen er bindende for rekkefølgen. Endrer rammebetingelsene (f.eks. at det skal bli betalt), må planen takseres på nytt — da også kostnadspostene i §12 og §10.
