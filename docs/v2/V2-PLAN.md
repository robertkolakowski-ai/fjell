# V2-plan: culling, RAW, sammenligning, Lightroom-eksport og mobil

Status: plan, revidert 2026-12-13 (ingen kode). Omfang: kjernen i `core/`, CLI, Tauri-skall og skjermer for fotografer, deretter mobilfasen. Mål, faser, eierskap per fil, åpne spørsmål, akseptkriterier. Veikartet (`docs/VEIKART.md`) styrer rekkefølgen; denne planen endrer det ikke. Detaljsider: `RAW-OG-PAR.md`, `EKSPORT.md`, `MOBIL.md`. Hva som er endret fra første utgave og hvorfor: del 13.
Bindende regler: `CLAUDE.md` (ingen hard sletting, alt kan angres, originaler endres aldri, appen foreslår, on-device, ingen nye nettverkskall, < 100 ms p95, kald oppstart < 1,5 s, WCAG AA, nb + en, én fase = én gren og én PR).

Utgangspunkt (lest fra repoet ved `8c0c19f`, 2026-12-13):
- V1 har serier, beskyttelse, forslagsregler, personer (ansiktsindeks av som standard), dashboard, robusthet (backup, diagnose, styrt indeksering), søk og valgfri skyanalyse for søk i kjernen; skjermene finnes mot MockBridge og `Fjell`. Ingenting er verifisert på Windows (Narrator/NVDA, ekte WIC, V1-jobbene på `windows-latest`), jf. `VEIKART.md` «Hva som gjenstår før V1 er ferdig».
- Modeller: ansiktsstien (YuNet + SFace via `tract`, bak featuren `onnx`) er implementert og kjørt mot ekte modeller på Linux, men ikke koblet inn i `Fjell` eller skallet (`v1/MODELLER.md` avsnitt 9–10). **Ingen øyemodell** finnes. Terskler er kalibrert bare mot syntetisk korpus (`v1/KALIBRERING-V1.md`).
- `fjell-ffi` speiler hele V1-flaten (36 av 36, paritetstest; `v1/FFI.md`). Robusthets-, søke- og smartflaten er ikke speilet (`NOT_MIRRORED_API`).
- Migreringer finnes til og med `007_smart_caption.sql`; V2 får `008_v2.sql`.
- `action_log.op` har CHECK `('trash','restore','keep','purge')` (`001_init.sql`). Ack-porten for `ProtectedByScope` ligger i `api/fjell_ops.rs` (`needs_ack`), ikke i `actions::commit` (V1-gjeld).
- Nettverk: oppdateringssjekken og den valgfrie skyanalysen (`fjell-smartnet`, av som standard; `PERSONVERN.md`) er de eneste nettverkskallene. V2 legger ikke til noe.
- HEIC og RAW dekodes bare via WIC på Windows og er aldri prøvd mot ekte filer (`mvp/DEKODING.md`).

Disse hullene er forutsetninger for V2 (fase V2-0), ikke noe V2 løser ved siden av.

## 1. Mål

1. **Culling**: fotografen går gjennom en jobb (mappe, serie eller dato) og setter stjerner (0–5), flagg (behold, forkast, ingen) og fargeetikett med hurtigtaster **og** knapper. Dette er brukerens egne vurderinger. Appen foreslår bare (f.eks. «foreslått behold» fra serier) og setter aldri en vurdering uten at brukeren godtar.
2. **Sammenligning**: 2–4 bilder side om side med synkronisert zoom og panorering, også på tvers av serier og mapper (V1 sammenligner bare innenfor en serie, `SeriesCompare`). Velg vinner, stjerner og flagg direkte i visningen.
3. **RAW+JPEG-par**: filer med samme grunnnavn i samme mappe vises og behandles som ett motiv, med synlig valg for «bare JPEG» og «bare RAW».
4. **Ikke-destruktive metadata**: vurderinger lagres i Fjells egen indeks og skrives tilbake bare når brukeren velger det, aldri inn i originalfilen.
5. **Eksport**: CSV/JSON for alle formater, og XMP-sidefiler der Lightroom faktisk leser dem (proprietær RAW, se 3.4), uten å endre originaler. Capture One er stretchmål (`EKSPORT.md`).
6. **Mobil** (etter at MVP og V1 er stabile): SwiftUI/PhotoKit og Kotlin/MediaStore på UniFFI-speilet. Ingen mobilkode før da (beslutning 2026-11-11).

Forslag blir fortsatt kort og beslutninger går fortsatt via `actions` (plan, bekreftelse, én batch, angre). Culling endrer ikke dette: en «forkast»-markering er en etikett, ikke en sletting.

## 2. Brukerhistorier (fotograf)

| # | Historie | Kriterier (del 8) |
|---|---|---|
| H1 | Som bryllupsfotograf går jeg gjennom 1 800 bilder og setter stjerner med tastene 0–5, `P` (behold), `X` (forkast) og `U` (fjern flagg), uten å vente på noe. | A1, A2, A14 |
| H2 | Alt jeg kan gjøre med tastene kan jeg gjøre med knapper (tilgjengelighet), og tastene står i F1-hjelpen. | A8 |
| H3 | Jeg angrer en hel økts stjerner og flagg med ett «Angre økt», og enkeltvis med Ctrl+Z. | A3 |
| H4 | Jeg ser «Forkastet: 312 bilder» og kan velge «Flytt forkastede til Nylig slettet». Appen viser konsekvensene (størrelse, beskyttede bilder, RAW+JPEG-par) og krever bekreftelse. Selve flagget sletter ingenting. | A4, A5 |
| H4b | Bilder med «behold» eller 4–5 stjerner kan aldri bli med i en slik plan uten egen bekreftelse (som beskyttelse i V1). | A5 |
| H5 | Jeg velger 3 bilder fra ulike serier og sammenligner dem med synkronisert zoom til 100 %, og «zoom til øyne» når en øyemodell finnes. | A6, A7 |
| H6 | Jeg har RAW+JPEG fra kameraet. Paret er ett motiv; stjerner gjelder begge filene; jeg kan flytte bare JPEG-en til Nylig slettet og beholde RAW. | A9, A10 |
| H7 | Jeg ser hvorfor appen foreslår et bilde som beste i serien (begrunnelsesmerke) og kan overstyre. Appen dømmer ikke. | A11 |
| H8 | Vurderingene mine ligger i Fjells indeks. Originalfilene har uendret sjekksum etter en hel økt. | A12 |
| H9 | Jeg eksporterer stjerner og etiketter som XMP-sidefiler for RAW-filene mine til Lightroom. Jeg ser en forhåndsvisning («412 sidefiler skrives, 3 finnes fra før og flettes, 40 JPEG og DNG får ingen sidefil») og kan angre eksporten. | A13, A15 |
| H10 | Jeg kan eksportere til en egen mappe i stedet for ved siden av originalene, og få en CSV/JSON med alt (også JPEG og DNG). | A13 |
| H11 | (Mobil, senere) Jeg culler på iPhone og Android med samme vurderinger, lagret lokalt på enheten (ingen sky). | A17 |

## 3. Teknisk retning

Forslag til beslutninger som tas i fasenes tynne kontrakter (del 5). Det som krever produkteiers ja står i del 7.

### 3.1 Vurderinger og metadata (`culling`)

- Ny tabell `rating(asset_id PK, stars 0..5, flag 0 ingen/1 behold/2 forkast, color 0..5, updated_at, source)`. `color` følger Lightroom-settet (ingen, rød, gul, grønn, blå, lilla). `source` skiller bruker (`user`) fra importert (`import`) og godtatt forslag (`suggestion`). Ingen rad = ikke vurdert (ulikt «0 stjerner»; UI viser forskjellen).
- **Egen angrelogg, ikke `action_log`**: `rating_log(seq PK, session_id, asset_id, before, after, at)`. `before`/`after` er hele vurderingen (eller «ingen rad»). Ctrl+Z skriver tilbake `before` for siste `seq`; «Angre økt» gjør det for alle rader i `session_id` i omvendt rekkefølge, i én transaksjon. En angring logges selv som ny rad, slik at den også kan angres.
  Begrunnelse: `action_log` vokter filflytting (I1–I16, CHECK på `op`) og bør ikke skrives om for metadata som endres tusenvis av ganger per økt. Med egen logg trenger V2 ingen omskriving av `action_log` i det hele tatt.
- `rating` og `rating_log` er brukerens egen mening, ikke avledet data: `face_index_wipe`, reindeksering og `algo_ver`-bytte rører dem ikke. De tas med i indeksbackup (`v1/BACKUP.md`). Når et bilde forsvinner fra indeksen, følger vurderingen raden (samme regel som `protection`); den overlever ikke omdøping utenfor Fjell (`RAW-OG-PAR.md` del 4).
- **Par**: vurderinger lagres på parets `primary_id` (`RAW-OG-PAR.md` del 4). `culling` kjenner ikke par; `api` slår opp primær før `rate`, og `ratings` svarer for begge halvdeler.
- «Forkast» er **ikke** `state = trashed`. Sletting skjer bare via `actions::plan` bygget fra et filter («alle forkastede i denne jobben»). Planen viser konsekvenser (`ConsequenceCode::Rejected`) og krever bekreftelse for behold-flaggede og 4–5-stjerners bilder (`ConsequenceCode::RatedKeep`). Ack-porten flyttes inn i `actions::commit` i V2-0, før noen ny planbygger finnes (R7).
- Hurtigtaster hører til `desktop/`; kjernen kjenner bare `rate(ids, Rating, session) -> seq`. Hver tast har en knapp (CLAUDE.md).
- Flaskehalsen for «uten å vente» (H1) er forhåndsbildene, ikke databasen: Culling-skjermen forhåndslaster ±3 bilder fra diskcachen (beslutning 21) og avbryter lasting som ikke trengs lenger.

### 3.2 RAW og par (`pairs`, forhåndsbilde i `fjell-fs`)

Detaljer i `RAW-OG-PAR.md`. Kort:
- Par er en egen tabell `asset_pair(pair_id, primary_id, secondary_id, kind)` bygget av skanningen på (mappe, grunnnavn, ulik endelse), ikke en ny `grp.kind` (unngår tabellomskriving av `grp`).
- **Culling og analyse går på det innebygde JPEG-forhåndsbildet i RAW-filen**, ikke full RAW-dekoding. Det gir visning innenfor budsjettene og deterministiske hasher uavhengig av WIC-kodek. Full dekoding (100 %-zoom på sensordata) går via WIC som i dag og kan gi `Unavailable`.
- **Leseren bor i `fjell-fs/src/raw/`** og er egen, minimal TIFF/IFD-kode uten ny avhengighet (spørsmål 3 og 4). `fjell-core` har ingen bildeformatavhengighet (CLAUDE.md), og `fjell-fs` eier dekodingen allerede (`thumb.rs`, `wic.rs`). Ingen ny krate, ingen ny rad i `[crates]` i `layers.toml`.
- Hvilke endelser som er RAW, og hvilket filhode de har, er data (én tabell), ikke spredt kode.

### 3.3 Sammenligning (`compare`)

- `CompareSet` (2–4 `AssetId`) er en ren lesemodell: bilde, vurdering, par og serie per id. Den er liten og hører til fasen V2-4 sammen med skjermen; synkronisert zoom og panorering er UI-tilstand. V1s `SeriesCompare`/`series_compare` beholdes som spesialtilfelle.
- Visningsbilder kommer fra diskcachen i skjermstørrelse; 100 %-zoom laster fullbilde på forespørsel og slipper det igjen (bare ett fullbilde om gangen, R3).
- Tastatur: `1–4` velger bilde, `+`/`-` zoom, piltaster panorerer, `Space` veksler; alt har knapp. Skjermleseren sier «Bilde 2 av 3, 4 stjerner, behold».
- Fokusmaske er ren beregning på forhåndsbildet (Laplace i `quality`-stil, ingen modell), og er det første som kuttes ved tidspress. «Zoom til øyne» krever øyemodell, som ikke finnes; den er utenfor V2 til en modell er valgt (`Unavailable`, aldri «ingen funn»).

### 3.4 Eksport (`export`)

Detaljer i `EKSPORT.md`. Eksporten **skriver nye filer**, aldri i originalfilene. CSV/JSON kommer først og virker for alle formater. XMP-sidefiler skrives **bare for proprietær RAW** (CR2, NEF, ARW, ORF, RW2 osv.): ifølge Adobes brukerforum leser Lightroom Classic metadata fra selve filen for JPEG og TIFF og ignorerer sidefilen, og for DNG kan en nyere sidefil overstyre metadata som ligger i DNG-en (risiko R12). Begge deler må bekreftes i en manuell Lightroom-test før XMP-delen bygges (spørsmål 18).

To moduser: «til egen mappe» (standard) og «ved siden av originalene» (eget valg, forhåndsvisning, angrebar). Eksisterende `.xmp` leses og flettes (ukjente noder bevares); den gamle kopieres til appens historikkmappe først, slik at angre gjenoppretter den byte-lik. Angre fjerner bare en sidefil Fjell selv laget hvis sjekksummen fortsatt er den Fjell skrev; er den endret siden (Lightroom, brukeren), blir den liggende og rapporten sier det. Ingen nettverk, ingen sky.

### 3.5 Mobil

Detaljer i `MOBIL.md`. UniFFI-speilet utvides med V2-flaten (og den ikke-speilede V1-flaten) som en **egen fase før** noen mobilkode; adaptere (PhotoKit, MediaStore) implementerer `AssetSource` utenfor `fjell-core`; UI er tynt og native. Ingen iOS-/Android-kode før MVP og V1 er stabile.

## 4. Faser (vertikale skiver)

V1 ble bygget som én stor kontrakt og fem parallelle grener, fordi modulene var like store og godt forstått. V2 er annerledes: risikoen sitter i noen få ukjente (RAW-filhoder, Lightrooms XMP-oppførsel, lisenser), og verdien kommer i en tydelig rekkefølge. Derfor leveres V2 som **vertikale skiver**: hver fase går fra migrering til skjerm, har sin egen tynne kontrakt i samme gren og kan tas i bruk alene.

```
V2-0 (V1-gjeld + forutsetninger)
  └─> V2-1 Culling (JPEG) ─┬─> V2-2 Forkastede-plan
                           ├─> V2-3 Par + RAW-forhåndsbilde ─┐
                           ├─> V2-4 Sammenligning            ├─> V2-R Sluttreview ─> V2-W Windows
                           └─> V2-5 Eksport (CSV/JSON, XMP) ─┘
V2-R ─> V2-M0 FFI-speil ─┬─> mobile/ios ────┐
                         └─> mobile/android ┴─> Mobil-integrer   (først etter stabil MVP+V1)
```

| Fase | Innhold | Avhenger av | Gren |
|---|---|---|---|
| V2-0 | Ack-porten flyttes fra `api/fjell_ops.rs` til `actions::commit` med uendret V1-oppførsel og egne tester (R7). Avklar F-spørsmålene (del 7). Ikke en del av V2-0, men forutsetning for V2-W: V1 Windows-verifisert (`v1/WINDOWS-V1.md`) | V1 | `v2/ack-gate` |
| V2-1 | Culling for JPEG/HEIC: `008_v2.sql` (`rating`, `rating_log`), modul `culling`, `rate`/`ratings`/`rating_undo`/`rating_undo_session` i `FjellApi`, `MemApi`, `Fjell`, CLI `rate`, skall-DTO, bridge (core/tauri/mock), Culling-skjerm med taster og knapper, forhåndslasting, i18n `culling` | V2-0 | `v2/culling` |
| V2-2 | «Flytt forkastede til Nylig slettet»: `rejected_plan(filter)` via `actions::plan`, `Rejected` og `RatedKeep` med ack, knapp og bekreftelsesdialog | V2-1, F1, F2 | `v2/rejected` |
| V2-3 | Par og RAW: `fjell-fs/src/raw/` (forhåndsbilde), `asset_pair` (egen migrering `009_pairs.sql` eller i `008` hvis V2-1 ikke er merget), `fingerprint.preview_source` og reanalyse, `PairHalf`, «bare JPEG»/«bare RAW»/«del opp paret», kort med begge filnavn | V2-1 | `v2/raw-pairs` |
| V2-4 | Sammenligning: `compare_set`, Compare-skjerm med synkronisert zoom/panorering, vinner, vurderinger, skjermleser | V2-1 | `v2/compare` |
| V2-5 | Eksport: først CSV/JSON (alle formater), deretter XMP for proprietær RAW med fletting, historikkopi og angre (`export_job`, `export_file`) | V2-1; XMP-delen også V2-3 og spørsmål 18 | `v2/export` |
| V2-R | Sluttreview: `code-review` mot hele V2-diffen og full `just check`, `just desktop-check`, `just i18n` | V2-1–V2-5 | `v2/review` |
| V2-W | Windows-verifisering (M9-stil): ekte RAW per kamera, WIC-RAW, Narrator/NVDA, ytelse, Lightroom-import | V2-R | `v2/windows` |
| V2-M0 | FFI-speil for V2-flaten (og robusthet/søk etter eiers valg) | V2-R | `v2/ffi` |
| V2-M1/M2 | iOS og Android, parallelt | V2-M0 + inngangskriterier i `MOBIL.md` | `mobile/ios`, `mobile/android` |

V2-2, V2-3, V2-4 og V2-5 (CSV/JSON-delen) kan gå parallelt etter V2-1. De rører delvis de samme delte filene (`api/mod.rs`, `i18n`, bridge-typene); den som merger sist, fletter. Det er færre og mindre konflikter enn i V1, fordi hver fase bare legger til egne metoder og nøkler.

## 5. Tynne kontrakter og eierskap per fil

Hver fase starter med en **tynn kontrakt i samme gren**: modelltyper, migrering, `FjellApi`-metoder med standardimplementasjon, `layers.toml` og ARKITEKTUR del 2, i18n-nøkler og bridge-typer for akkurat den fasen. Først deretter skrives logikken, test først. Rekkefølgen fra CLAUDE.md gjelder: `docs/mvp/ARKITEKTUR.md` først, så `tools/check-layers/layers.toml`, så koden.

| Fase | Nye moduler og filer (eier) | Delte filer som endres (bare tillegg) |
|---|---|---|
| V2-0 | `actions/commit.rs`, `actions/tests/` (ny ack-test), `api/fjell_ops.rs` (porten fjernes) | `model/plan.rs` bare hvis `Acks` må utvides; ingen migrering |
| V2-1 | `src/culling/`, `store/culling.rs`, `store/008_v2.sql`, `model/v2.rs` (`Rating`, `Flag`, `Color`, `RatingSource`, `RatingSeq`, `SessionId`), `api/fjell_v2.rs` + `fjell_v2_tests.rs`, `desktop/src/screens/Culling*.svelte`, `desktop/e2e/culling.spec.ts`, `shell/src/dto_v2.rs`, `desktop/src/bridge/types-v2.ts`, `mock-v2.ts` | `model/mod.rs`, `store/migrate.rs`, `store/migrate_tests.rs`, `store/mod.rs`, `api/mod.rs`, `api/types.rs`, `api/mock.rs`, `lib.rs`, `layers.toml`, ARKITEKTUR, i18n, bridge-implementasjonene, `fjell-cli` |
| V2-2 | `actions/plan/rejected.rs` (eller tilsvarende), `desktop/src/screens/Rejected*.svelte` | `model/plan.rs` (`Rejected`, `RatedKeep`), `api/`, i18n |
| V2-3 | `fjell-fs/src/raw/`, `core/testdata/raw/` (syntetiske fixtures), `src/pairs/`, `store/pairs.rs`, migrering for `asset_pair` og `fingerprint.preview_source` | `model/v2.rs` (`PairId`, `PairKind`, `PairView`, `PreviewSource`, `RawKind`), `model/plan.rs` (`PairHalf`), `pipeline/`, `api/`, i18n |
| V2-4 | `src/compare/`, `desktop/src/screens/Compare*.svelte` | `model/v2.rs` (`CompareSet`), `api/`, i18n |
| V2-5 | `src/export/`, `store/export.rs`, `fjell-fs/src/export.rs` (skriving av sidefiler bak trait, kjernen skriver ikke), `core/testdata/xmp/`, `desktop/src/screens/Export*.svelte` | `model/v2.rs` (`ExportSpec`, `ExportPlan`, `ExportReport`, `ExportTarget`), migrering for `export_job`/`export_file`, `api/`, i18n |

Faste regler for alle faser:
- Nye L2-moduler (`culling`, `pairs`, `compare`, `export`) bruker bare `model` og `store`, aldri hverandre; samspillet (par → primær, vurderinger i sammenligning og eksport) skjer i `api`.
- Kjernen har ingen skrivende plattformkall (CLAUDE.md). Eksporten bygger en plan i kjernen; selve skrivingen av `.xmp`, CSV og JSON skjer i `fjell-fs` bak et smalt trekk som bare kan opprette filer med de endelsene og aldri åpne en bildefil for skriving.
- Migreringer: «fra tom» og «fra forrige» gir lik dump; triggere og I1–I16 urørt; ingen omskriving av `action_log`. Nye tabeller har ingen bildedata eller fritekst.
- Hver ny modul får modulhode («Avhenger av:», «Grensesnitt:») og en smoketest i `src/<modul>/tests.rs`.
- Nye avhengigheter: bare i V2-5 (XML-parser for fletting av XMP). Kandidat: `quick-xml` (MIT, ifølge prosjektet; må bekreftes med `cargo deny check`), `--locked`, og `just third-party` i samme PR. V2-3 legger ikke til noen.

## 6. Slik startes neste arbeid

1. `v2/ack-gate` (V2-0): liten, ren refaktor. Ferdig når V1-oppførselen er uendret (alle eksisterende tester grønne uten endring) og en ny test viser at `actions::commit` avviser en plan med `ProtectedByScope` uten ack, uansett hvem som kaller.
2. `v2/culling` (V2-1): én agent, tynn kontrakt først, så kjerne, skall og skjerm. Dette er første fase som gir fotografen noe å bruke.
3. Deretter etter eiers prioritet. Anbefalt rekkefølge: V2-3 (størst teknisk usikkerhet, bør avdekkes tidlig), V2-4, V2-2 (når F1/F2 er avgjort), V2-5.
4. `v2/review`, så `v2/windows`.
5. Mobil er **utenfor** dette løpet og starter først når inngangskriteriene i `MOBIL.md` er oppfylt.

## 7. Åpne spørsmål

**F** = må avgjøres før fasen starter; **U** = kan avgjøres underveis. Planens anbefaling står etter «Forslag».

1. **F (V2-2), produkt: skal «behold»-flagg og stjerner gi beskyttelse?** Forslag: «behold» og 4–5 stjerner gir egen ack-kategori `RatedKeep` i planen (som `ProtectedByScope`), uten å være en `protection`-rad og uten å telle i dashboardets beskyttelsestall.
2. **F (V2-2), produkt: skal «Flytt forkastede» finnes i V2?** Fotografer vil ha den, men den er den farligste knappen i appen. Forslag: ja, men bare som vanlig plan med bekreftelse, aldri som ett trykk, og i en egen fase og PR.
3. ~~**F, arkitektur: egen `fjell-raw`-krate eller utvidelse av `fjell-fs`?**~~ Forslag i denne revisjonen: `fjell-fs/src/raw/` (3.2). Egen krate bare hvis et eksternt RAW-bibliotek velges.
4. **F (V2-3, V2-5), lisens: RAW-forhåndsbilde og XMP.** Forslag: egen minimal TIFF/IFD-leser (ingen avhengighet). LibRaw og rawloader/rawler har LGPL-vilkår og er ikke brukbare uten vedtak. XMP: `quick-xml` til fletting (lisens bekreftes med `cargo deny check`); skriving av ny sidefil trenger ingen parser.
5. **F (V2-3), produkt: RAW-formater i første utgave.** Forslag: DNG, CR2, NEF og ARW først; ORF og RW2 i samme fase hvis fixtures er klare (TIFF-lignende, men med egne magiske tall i filhodet). CR3 (ISO-BMFF) og RAF har annen konteiner og kommer senere.
6. **U: hvilken fil eier sidefilen i et par?** Forslag: RAW-filen (`bilde.xmp` ved siden av `bilde.NEF`); JPEG får ingen (Lightroom leser den uansett ikke, 3.4).
7. **U, XMP: flagg.** `xmp:Rating` (−1 = avvist, 0–5) og `xmp:Label` er standardisert; behold-flagget bor i Lightrooms katalog og har ingen sikker XMP-form. Planen lover ikke at flagg overføres før det er testet i Lightroom Classic/Bridge.
8. **U: Capture One.** Egen katalog; leser trolig `xmp:Rating` ved import (ikke verifisert). Stretchmål.
9. **F (V2-5), sikkerhet: eksport ved siden av originalene skriver nye filer i brukerens mapper.** Forslag: tillatt som eget valg, aldri over eksisterende fil uten kopi til historikk, alltid med forhåndsvisning; standard er egen mappe. Bildefilene røres ikke; sidefiler er egne filer.
10. **U: par-signal.** Samme mappe og grunnnavn er nok; tidsstempel bare som tilleggssignal ved kollisjon (to kameraer, samme filnummer). Flertydige tilfeller (CR2 + DNG, to JPEG) danner ikke par.
11. **U**: video og Live Photo-par er utenfor V2.
12. **F (mobil): synk av vurderinger mellom PC og telefon?** Forslag: nei i V2; filbasert eksport/import (JSON) hvis ønsket.
13. **U: serieterskler for rask serieopptak.** `serieglipp 10 s` (V1) kan være feil for sport og burst. Krever etikettert ekte korpus (som K8).
14. **U: ytelse ved 250 000+ RAW.** Målt bare på Linux (`mvp/YTELSE-STORT.md`); se R3.
15. **U: Windows RAW-kodek.** WIC-RAW krever Microsoft «Raw Image Extension»; appen kan ikke installere den. Forhåndsbilde-stien reduserer avhengigheten, men 100 %-zoom trenger kodeken.
16. **F (V2-3): reanalyse ved ny forhåndsbildekilde.** Forslag: `fingerprint.preview_source` lagres, og endret kilde utløser reanalyse (beslutning 14).
17. ~~**F: ack-porten.**~~ Flyttes i egen fase V2-0 (R7), ikke i en kontrakt.
18. **F (V2-5, XMP-delen): Lightroom-oppførsel.** Bekreft manuelt i Lightroom Classic på Windows: (a) JPEG + `.xmp` ignoreres, (b) NEF/CR2/ARW + `.xmp` leses ved import og ved «Read Metadata from Files», (c) DNG + nyere `.xmp` overstyrer innebygd metadata, (d) `xmp:Rating = -1` gir «Rejected». Resultatet avgjør hvilke formater som får sidefil. Kilde for antakelsene: Adobes brukerforum, ikke Adobe-dokumentasjon.
19. **U: import av vurderinger.** Lese `xmp:Rating` fra eksisterende sidefiler inn i `rating` (`source = import`) er nyttig, men utenfor V2-1. Forslag: vurderes etter V2-5.

## 8. Akseptkriterier

Hver fase er ferdig når:
- `cargo fmt --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`, `cargo test` i `core/testdata`, `check-layers` (med selvtest), `cargo deny check` og `python3 tools/gen-i18n/gen_i18n.py --check` er grønne (`just check`, `just i18n`), og `just desktop-check` når fasen rører `desktop/`.
- En ny migrering gir lik dump fra tom og fra forrige versjon, bevarer data og triggere, og `action_log` er uendret.
- Alt fasen eier er implementert test først; ingen CLAUDE.md-regel er brutt; modulhoder og berørte dokumenter er oppdatert; PR-beskrivelsen skiller «kjørt og grønt», «kun Linux» og «ikke verifisert».

V2 er ferdig når følgende er oppfylt og dokumentert:

| # | Kriterium | Test | Fase |
|---|---|---|---|
| A1 | Å sette stjerne, flagg eller etikett på ett bilde tar < 100 ms p95 (kjernen, inkl. skriving og logg) | Ytelsestest på 100 000 rader, `fjell-cli perf`-mønster | V2-1 |
| A2 | Neste bilde i culling (forhåndsbilde fra cache) < 100 ms p95; kald oppstart < 1,5 s med V2-tabellene | Kjernetest og e2e; Windows ikke verifisert før V2-W | V2-1 |
| A3 | Hver vurdering og hele økter kan angres; angre gir lik tilstand som før, rad for rad | Egenskapstest: tilfeldige sekvenser av `rate`, `undo` og `undo_session` | V2-1 |
| A4 | Flagget «forkast» endrer aldri `asset.state` og flytter ingen fil | Test: etter 1 000 forkast-flagg er alle `state = active` og filsystemet uendret | V2-1 |
| A5 | Planen for forkastede krever ack for «behold» og 4–5 stjerner og viser konsekvenser; ack håndheves i `actions::commit`; ingen automatisk sletting finnes | Test i `fjell_v2_tests.rs` og `actions/tests/` | V2-0, V2-2 |
| A6 | Sammenligning av 2–4 bilder på tvers av serier og mapper; vinner kan velges; kan angres | Kjernetest og Vitest | V2-4 |
| A7 | Synkronisert zoom og panorering er jevn (60 fps-mål) og har knappealternativ | e2e (Chromium her; WebView2 ikke verifisert) | V2-4 |
| A8 | Alle hurtigtaster har knapp; WCAG AA; skalering 100–200 %; høykontrast; Narrator/NVDA | `npm run check/test/contrast`, axe, e2e; Narrator/NVDA **ikke verifisert** før V2-W | alle UI-faser |
| A9 | RAW+JPEG-par dannes riktig (samme mappe og grunnnavn; ikke på tvers av mapper; flertydige danner ikke par) og er idempotente ved ny skanning | Golden-test på syntetisk mappe | V2-3 |
| A10 | Vurdering på et par gjelder begge filer; «bare JPEG» og «bare RAW» virker og kan angres | Kjernetest | V2-3 |
| A11 | Hvert forslag og hver foreslått vurdering har begrunnelsesmerke og settes aldri uten brukerens godkjenning | Test: ingen `rating` med `source = suggestion` uten brukerhandling | V2-1 |
| A12 | Sjekksum, størrelse og endringstid på originalene er uendret etter økt, eksport og angre | Sjekksumtest som i `fjell_v1_tests.rs` | V2-1, V2-5 |
| A13a | CSV/JSON inneholder alle vurderinger for alle formater, er versjonert og trygg mot CSV-injeksjon | Golden-filer, rundtur | V2-5 |
| A13b | XMP-sidefiler skrives bare for formatene spørsmål 18 godkjenner, er gyldige (riktig `xmp:Rating` og `xmp:Label`) og bevarer ukjente noder ved fletting | Golden-XMP, rundtur; Lightroom-import manuelt i V2-W | V2-5 |
| A14 | 1 800 bilder kan culles uten at UI blokkeres; indeksering skjer i bakgrunnen med lav prioritet | Ytelses- og e2e-test | V2-1 |
| A15 | Eksport kan forhåndsvises og angres; flettede sidefiler gjenopprettes byte-lik; en sidefil som er endret etter eksporten blir liggende | Skriv, flett, endre, angre, sammenlign sjekksum | V2-5 |
| A16 | Ingen nye nettverkskall; vurderinger, forhåndsbilder og eksport går aldri gjennom `fjell-smartnet` eller oppdateringssjekken; ingen eksterne fonter eller CDN | `nonet`-testene utvidet til de nye skjermene og kommandoene | alle |
| A17 | (Mobil) samme vurderinger og begrunnelseskoder via UniFFI; tynt UI | Rundtur-test mot speilet; ikke verifisert før mobilfasen | V2-M0 |

## 9. Testplan

Test først; aldri svekke eller hoppe over tester for å få grønt.

- **Kjerne (Linux)**: enhetstester per modul, egenskapstester for angre (A3), golden-tester for par (`testdata`), migreringstester (fra tom = fra forrige), sjekksum av originaler (A12), `check-layers` med selvtest, `cargo deny check`.
- **Integrasjon**: `api/fjell_v2_tests.rs` vokser per fase: skann syntetisk korpus (med RAW+JPEG-par fra V2-3), sett vurderinger, bygg «forkastet»-plan og krev ack (V2-2), eksporter (V2-5), angre alt, sammenlign databasedump og filsystem med utgangspunktet. `fjell-cli`: `rate`, `pairs`, `export` med tester; ingen kommando sletter bilder.
- **Ytelse**: `fjell-cli perf` utvidet med `rating`-skriving på 100 000 og 250 000 rader; p95 mot A1/A2; merkes «ikke målt på Windows».
- **Frontend**: `npm run check`, `npm test`, `npm run contrast`, `npm run build`, axe, e2e (Playwright/Chromium) per skjerm, skalering 100–200 %, høykontrast, pseudo-lokalisering og nb-tekstlengde, nonet.
- **RAW-leser**: syntetiske TIFF-fixtures og fuzz-lignende byteflips (`RAW-OG-PAR.md` del 5); aldri panikk.
- **XMP**: golden-filer: ingen eksisterende sidefil, eksisterende fra Lightroom med ukjente noder (bevares), korrupt XML, skrivebeskyttet, lang sti, Unicode. Kompatibilitet med ekte Lightroom/Bridge er **ikke verifisert** her og er manuell Windows-test (spørsmål 18, V2-W).
- **Windows (ikke verifisert her)**: WIC-RAW, ekte RAW per kamera, Narrator/NVDA, WebView2-ytelse, kald oppstart, minnebruk for 100 %-zoom på 45+ MP, bygg av `fjell-desktop`. Oppskrift: `mvp/WINDOWS-TEST.md` og `mvp/E2E-WINDOWS.md`.

## 10. Risiko

| # | Risiko | Konsekvens | Tiltak |
|---|---|---|---|
| R1 | **RAW-dekoding**: WIC-kodek varierer per maskin og kamera; CR3/RAF har egne konteinere; ingen ekte RAW er prøvd | Visning mangler eller hash drifter | Innebygd forhåndsbilde som standard med `Unavailable` og forklaring, aldri feil; fixtures per format; kamerastøtte som data; V2-3 tidlig i rekkefølgen |
| R2 | **Lisens**: RAW-biblioteker (LibRaw, rawloader) har LGPL/GPL eller egne vilkår; `deny.toml` tillater dem ikke | Kan ikke bygges eller distribueres | Egen minimal TIFF-leser; eneste nye avhengighet er XML-parseren i V2-5 |
| R3 | **Ytelse og minne for store bibliotek**: 250 000+ RAW, 45+ MP fullbilder, 100 %-zoom i flere ruter | Brudd på 100 ms / 1,5 s; RSS over budsjett (dagens 250 000-måling var ca. 280 MB, kun Linux) | Forhåndsbilde og diskcache for alt unntatt eksplisitt 100 %-zoom; ett fullbilde om gangen; batchet skriving; måling på referansemaskin før lansering |
| R4 | **XMP-kompatibilitet**: Lightroom ignorerer sidefiler for JPEG/TIFF, leser ikke endrede sidefiler automatisk, og flagg er katalogdata | Brukeren tror stjerner er overført | Sidefil bare for verifiserte formater; ærlig eksport-UI («Slik leser du dem inn», «JPEG og DNG får ingen sidefil»); CSV/JSON for alt |
| R5 | **Ødelagt eller overskrevet sidefil** fra annet program | Tap av brukerens Lightroom-metadata | Flett, aldri erstatt uten kopi til historikk; forhåndsvisning; atomisk skriving; angre rører ikke en sidefil som er endret etter eksporten |
| R6 | **«Forkast» oppfattes som sletting**, eller «Flytt forkastede» blir ett trykk | Tap av uerstattelige bilder; tillitsbrudd | Plan, konsekvensvisning og ack for behold/høy stjerne; flagget flytter aldri filer (A4); UI sier «markert», ikke «slettet»; egen fase V2-2 |
| R7 | **Ack-porten ligger utenfor `actions::commit`** (V1-gjeld) | Nye planbyggere kan omgå den | Egen fase V2-0 før noen ny planbygger finnes |
| R8 | **Par feilkoblet** (to kameraer, samme filnummer; omdøpte filer) | Beslutning treffer feil fil | Samme mappe + grunnnavn + tidssignal; paret viser alltid begge filnavn; «Del opp paret» er angrebar |
| R9 | **V1-hull**: ingen øyemodell, ansiktsmodell ikke koblet inn, ukalibrerte terskler, V1 ikke Windows-verifisert | V2 bygger på sand | V2-0 avklarer; «zoom til øyne» er utenfor V2 til en modell finnes; V2-W krever V1 Windows-verifisert |
| R10 | **Omfang**: culling, RAW, sammenligning, eksport og mobil | Én-fase-én-PR brytes; forsinkelse | Vertikale skiver (del 4); hver fase kan leveres alene; kutt først fokusmaske, så XMP-delen av eksporten; Capture One er stretchmål |
| R11 | **Mobil**: batteri/varme, PhotoKit/MediaStore-begrensninger, plattformens egen slettedialog | Dårlig opplevelse; «alt kan angres» kan ikke holdes likt | Se `MOBIL.md` del 4; ikke i V2-kjernen |
| R12 | **DNG + sidefil**: ifølge brukerrapporter leser Lightroom en `.xmp` som er nyere enn DNG-en i stedet for metadata i DNG-en | En sidefil med bare stjerner kan skjule fremkallingsinnstillinger brukeren har lagret i DNG-en | Ingen sidefil for DNG før spørsmål 18 er besvart; da bare som eget valg med advarsel |
| R13 | **Delte filer mellom parallelle faser** (`api/mod.rs`, i18n, bridge-typer) | Flettekonflikter | Bare tillegg i delte filer; den som merger sist fletter; V2-1 legger alle felles mønstre først |

## 11. CLAUDE.md-regler som blir mest utsatt

| Regel | Hvor presset oppstår | Vern i planen |
|---|---|---|
| **Aldri hard sletting; alt kan angres** | «Flytt forkastede» og masse-handlinger på 1 000+ bilder; «bare JPEG» i et par; angre av eksport; mobilplattformenes egen slettedialog | Alltid via `actions::plan` til Nylig slettet, bekreftelse, angre per batch (A3–A5); eksport-angre flytter Fjells egne sidefiler til karantene og rører ikke endrede filer; mobil: `MOBIL.md` |
| **Originalfilers innhold endres aldri** | Tilbakeskriving av metadata; XMP ved siden av originalene; DNG-sidefil som overstyrer innebygd metadata | Ingen embedded skriving; sidefiler er nye filer; gammel sidefil kopieres til historikk; ingen DNG-sidefil som standard; sjekksumtest (A12, A15) |
| **Appen foreslår, dømmer ikke** | Auto-flagging av «beste» og «forkast»; auto-stjerner | Foreslåtte vurderinger har begrunnelsesmerke og settes aldri uten godkjenning (A11) |
| **On-device, ingen nye nettverkskall** | Synk mellom PC og telefon, sky-RAW, Lightroom-sky, fristelse til å bruke skyanalysen på vurderinger | Ingen synk; eksport er lokal fil; ingenting fra V2 går gjennom `fjell-smartnet`; nonet-tester (A16, spørsmål 12) |
| **Kjernen har ingen skrivende plattformkall** | Eksport skriver filer | Kjernen bygger planen; `fjell-fs` skriver bak et smalt trekk som bare oppretter sidefil-/eksportfiler (del 5) |
| **< 100 ms p95, kald oppstart < 1,5 s** | RAW-forhåndsbilder, 250 000 rader, flere 100 %-bilder, angrelogg | Innebygd forhåndsbilde, diskcache, forhåndslasting, ett fullbilde om gangen, egen `rating_log` med indeks (A1, A2, R3) |
| **WCAG AA, Narrator/NVDA, 100–200 %, høykontrast; hurtigtaster har knapp** | Culling er tastaturtungt; sammenligning er peker- og zoomtungt | Alle taster har knapp; skjermleserbeskrivelse per bilde; zoom og panorering har knapper; e2e per skjerm (A7, A8) |
| **Én fase = én gren og én PR** | Mange delte filer | Vertikale skiver med tynn kontrakt per fase; bare tillegg i delte filer (del 5, R13) |
| **Ingen iOS-/Android-kode i MVP** (beslutning 2026-11-11) | Fristelse til å starte mobil parallelt | Inngangskriterier i `MOBIL.md`; FFI-speilet først |
| **nb + en (nb 15–30 % lengre)** | Mange korte etiketter (taster, flagg) | Egne navnerom, pseudo- og nb-lengdetest |

## 12. Klar til å starte når

- **V2-0** kan starte nå: refaktoren er V1-gjeld og endrer ingen oppførsel.
- **V2-1** kan starte når V2-0 er merget. Den trenger ingen F-avgjørelser utover denne planen (tabellform, egen angrelogg), ingen ny avhengighet og ingen modell.
- **V2-2** krever avgjort spørsmål 1 og 2. **V2-3** krever spørsmål 4, 5 og 16. **V2-5** krever spørsmål 9, og XMP-delen i tillegg spørsmål 18.
- **V2-W** krever at V1 er Windows-verifisert (`v1/WINDOWS-V1.md`).
- Produkteier har bekreftet at V2-omfanget er riktig. Merk: `VEIKART.md` (forretningsmodell) sier at Fjell er gratis og uten betalingsvegger, så det finnes ingen «Pro»-pakke å levere mot; første utgave av planen viste til en slik. «AI-culling» i snever forstand (lukkede øyne, skarphet i ansikt) krever øyemodell og er ikke med i V2 slik planen står (3.3, R9).

## 13. Revisjon 2026-12-13: hva er endret og hvorfor

Første utgave ble skrevet ved `d41f848`; repoet var 98 commits videre da den ble lest på nytt.

| Endring | Hvorfor |
|---|---|
| Utgangspunktet oppdatert (migrering 008, FFI speiler V1, ansiktsstien implementert, `fjell-smartnet` finnes) | Første utgave hadde utdaterte premisser: den ville lagt `006_v2.sql` oppå eksisterende 006 og 007, og planla et FFI-arbeid som allerede er gjort |
| Kontrakt + fem parallelle grener erstattet med vertikale skiver og tynne kontrakter per fase | Risikoen i V2 sitter i noen få ukjente, og verdien kommer i rekkefølge; Culling for JPEG gir nytte uten RAW, XMP og nye avhengigheter |
| Vurderinger får egen `rating_log`; `action_log` røres ikke | Unngår tabellomskriving av den mest sikkerhetskritiske tabellen for metadata med høy frekvens |
| Ack-porten flyttes i egen fase V2-0 | Ren V1-gjeld; bør være på plass før noen ny planbygger finnes, og blir lettere å reviewe alene |
| RAW-leseren i `fjell-fs/src/raw/`, ikke ny krate | `fjell-fs` eier dekoding; egen TIFF-leser gir ingen ny avhengighet |
| XMP bare for proprietær RAW; CSV/JSON først; DNG-risiko (R12); spørsmål 18 | Lightroom ignorerer sidefiler for JPEG/TIFF og kan la en nyere sidefil overstyre DNG-metadata (Adobes brukerforum, må verifiseres) |
| Eksport-angre rører ikke en sidefil som er endret etter eksporten | Ellers kan angre fjerne Lightroom-arbeid gjort etter eksporten |
| `compare` er ikke lenger egen kjernegren; «zoom til øyne» utenfor V2 | Kjernedelen er en liten lesemodell; øyemodell finnes ikke |
| A13 delt i A13a/A13b; A16 sier «ingen nye nettverkskall» | Kriteriene må kunne oppfylles slik repoet faktisk er |
