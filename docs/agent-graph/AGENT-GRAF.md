# Agentgraf for Fjell: autonom gjennomføring av FULLVERDIG-PLAN med best-in-class-mål

**Status:** Plan (2026-12-05). Bindende forarbeid: `docs/FULLVERDIG-PLAN.md` (bindende), `docs/mvp/MVP-PLAN.md`, `docs/v1/V1-PLAN.md`, `docs/design/LOFT.md`, `docs/design/V2.md`, `CLAUDE.md`. Denne dokumentasjonen definerer **hvem som gjør hva, i hvilken rekkefølge, med hvilken beslutningsmyndighet** — så hele planen fullføres uten stopp.

**Mål:** Fjell skal være tett på de beste i klassen — **visuelt, i egenskaper og i brukergrensesnitt** — og agentgrafen skal gjennomføre alt som gjenstår **autonomt, uten å stoppe for valg**. Alle valg tas **iht FULLVERDIG-PLAN**: der planen har et definert valg, tar agenten det; der planen er eksplisitt, følger agenten det; der planen mangler, velger agenten det mest plan-tro alternativet og logger det i beslutningsloggen.

---

## 1. Best-in-class-mål (målbar, kontrollerbar)

### 1.1 Benchmark-landskap (klassens beste pr. 2026)

| Konkurrent | Styrke | Svakhet Fjell skal overgå |
|---|---|---|
| **Gemini 2** (MacPaw) | Mest polerte UI, ML-duplikatdetectering ~97 % visuell recall, auto-select | Kun macOS, betalt, begrenset kontroll, ingen uende-garanti på sletting |
| **Duplicate Cleaner Pro** | Kraftverktøy: RAW, EXIF-filtre, nettverksstasjon, batch-utvalg | Utilitær UI, betalt, ingen papirkurv/angre-modell |
| **Czkawka** | Rust, ekstremt rask, åpen kildekode, CLI | GTK-GUI som «modner», lite brukervennlighet, ingen skjermleser-støtte |
| **dupeGuru** | Fri, kryssplattform, fuzzy matching | Datert UI, 85 % visuell recall, ingen RAW, ingen serier/personer |
| **Apple Photos / Windows-alternativer** | Innbygd, rask | Eksternt bibliotek, begrenset utvalgstools |

**Fjells unike posisjon:** sikkerhetsmodellen (papirkurv, angre, karantene, doble bekreftelser), on-device-personvern, åpen kildekode og **gratis** — kombinert med UI-kvalitet på Gemini 2-nivå og kraft på Duplicate Cleaner Pro-nivå. Det er dette «tett på de beste i klassen» betyr: **minst like god visuelt og i UI som Gemini 2, minst like mange eigenskaper som Duplicate Cleaner Pro, raskere og friere enn alle**.

### 1.2 Kvalitetsgates (vurderes i hver fase, aldri sluppet)

**Visuell (D-agent):**
- `contrast` 100 % gjennom WCAG AA i alle tre temaer (lys, mørk, høykontrast); ingen heksverdier utenfor `tokens.css`; alle screener har skeleton/tom-/feil-/lastetilstand.
- Design-regressionsskjermbilder per skjerm og tema (lys/mørk/høykontrast, 100/200 %, bred/smal) — omtrentlig visuell kompakthet mot referanse-screenshots.
- Typografi- og afstandsskala fulgt; én aksentfarge; semantikk aldri farge-ensomme; Inter Variable lokalt (ingen eksterne fonter).

**Egenskaper (K/M/C-agent):**
- MVP + V1-funksjonsdekningsliste 100 % implementert og koblet i ekte skal (ikke bare MockBridge/CLI).
- Mindre mangler som klassen forventer: flere mapper, HEIC/RAW (WIC), video-duplikatater, serier, personer, regler, dashboard, sammenligningsvisning, tastatur-første arbeidsflyt, angre-historikk, hjelp, oppdatering.

**Brukergrensesnitt (U/T/B-agent):**
- Handlinger < 100 ms p95 i ekte appen; onboarding ≤ 60 s; axe 0 brudd; Narrator/NVDA kryss av; skalering 100–200 %; pseudo-lokale (+30 % tekst) uten avkutting; F1-hjelp; ingen nettverkskall; `MockBridge`-semantikk == TauriBridge == kjerne.

---

## 2. Agentregister (roller, eierskap, beslutningsmyndighet)

**Grunnregel (CLAUDE.md + FULLVERDIG-PLAN §1):** ingen agent kan bryte sikkerhets-, personvern- og ytelsesreglene. Kollisjon → orkestrator stopper **den konkrete endringen**, ikke arbeidet: agenten logger, vælger plan-tro alternativ, og grafen beveger seg videre (se §4).

| Agent | Nav | Ansvar (filer/område) | Beslutningsmyndighet | Må ikke gjøre |
|---|---|---|---|---|
| **O** | Orkestrator | `FULLVERDIG-PLAN.md`, `MVP-PLAN.md`, `VEIKART.md`, beslutningslogg, gates | Opplegg, prioritering, konflikter, **sikkerhetsbekjentematte** | Ingen direkte kodeendring i andre eierområder |
| **K** | Kjerne | `core/**` (fjell-core, fjell-fs, fjell-cli, fjell-models, fjell-ffi) | Algoritmer, API, sikkerhetsmodell, ytelse | Ingen plattformkode i kjernen; ingen snarveier rundt `Confirmed`/`PurgeTicket` |
| **S** | Sikkerhet | `core/**`, `desktop/src-tauri/**` (kappløp, lås, red team-funn) | Sikkerhetsretting, reprodusenter, `#[ignore]`-fjerning |  aldri svekke en test som vokter sikkerhet |
| **W** | Windows | `desktop/src-tauri/**`, `.github/workflows/**` (windows), `core/crates/fjell-fs/**` (Windows-del), NSIS-config | Windows-verifisering, Papirkurv, WIC, installasjon | Ingen endring som bryter CSP/capabilities |
| **U** | UI | `desktop/src/**` (skjermer, komponenter, bridge, router, i18n-runtime) | Grunnleggende layout, komponenter, flyt | Ingen filsystem/nettverkstilgang i frontend; ingen hardkodet tekst |
| **D** | Design | `desktop/src/lib/tokens.css`, `docs/design/**`, visuelle detaljer, temaer, interaksjoner | Alt visuelt: tokens, hierarki, bevægelse, tilstander | Ingen tokens utenfor `tokens.css`; ingen eksterne fonter/CDN |
| **T** | Test & kvalitet | `desktop/e2e/**`, `desktop/src/**` (tester), kontrast/axe/Playwright/bench | Teststrategi, budjettmål, gate-kryssing | Ingen svekket test for å få tilgang |
| **M** | Modell | `core/crates/fjell-models/**`, `models/**` (manifest, omformere), runtime-valg | Modellvalg (vei A fast), manifest, installasjonsløft | Ingen nett i analyse; usikker → `Unavailable`, aldri «ingen funn» |
| **C** | Kalibrering | `core/**` (kvalitet/hash), `core/testdata/real/**` (manifest), `ALGO_VER` | Terskler, ekte kalibrering, frys | Ingen terskel som skaper falske positiver for å jukse recall |
| **B** | Brukertest | `docs/brukbarhetstest/**`, `docs/BETA.md`, `docs/WINDOWS-TEST.md` | Brukbarhetsfunn, avkrysning | Ingen Funn som svekkes for å gi god karakter |
| **R** | Utgivelse | `.github/workflows/**` (beta/release), signering, `docs/RELEASE.md`, oppdateringsflyt | Signering (SignPath → usignert fallback), versjonering, release | Ingen nettverkskall utenfor oppdateringssjekken |
| **Doc** | Dokumentasjon | `README.md`, `docs/**` (unntatt eierområder til andre), `CHANGELOG.md`, juridiske | Ordlyd, konsistens, ikke-kommersiell linje | Ingen pris/betalingshenvisninger |

**Kvalitetsbenchmark-agent (Q)** — ingen egen fil, kører i parallell med D/U: kontinuerlig komparativ vurdering mot Gemini 2/Duplicate Cleaner Pro/Czkawka (skjermbilder, flyt-analyse, feature-lister), skriver «polish-backlog» som D/U tar. **Q har veto mot sluppet av visuelle/UI-elementer som er under klassens beste.**

---

## 3. Grafen: faser, baner, sjakter og looper

**Principp:** hver fase har en **inngang-gate** (forutsetninger), **utgang-gate** (DoD), og **auto-vedtak** på every check (se §4). Fase 2 og 3 kører parallelt med fase 1; fase 4 starter når skallen er koblet; looper er **bundet** (maks 3 runder) slik at grafen aldri cirkulerer uendeligt.

```
Fase 0 ─► Fase 1 ─► Fase 4 ─► Fase 5 ─► Fase 6   (kritisk sti)
          ▲          ▲          ▲
          │          │          │
      Fase 2 ───────┘          Fase 3 ───────┘
       (S,K)                 (C,M,K)
        parallelt med Fase 1      parallelt med Fase 1
          └─────────────► Fase 2/3 integrasjon ◄────┘
                               │
                              Q (benchmark) ◄── D/U (via polish-backlog)
```

**Mer konkret (noder med avhengighet):**

```
N0 Konsolidering:      O + Doc
   └─ LICENSE, main-rensing, ikke-kommersiell dokumentlinje
   └─ utgang: main grønn; plan-consistent

N1 Windows-verifisering:  W + T
   ├─ 1a fjell-fs + tests/windows.rs på windows-latest (W)
   ├─ 1b tauri build/dev, CSP (W)                ──► gate G1: DoD M9 A1–A3
   ├─ 1c NSIS + WebView2, norsk (W)
   ├─ 1d Papirkurv-kontroll + ytelse på referansemaskin (W+T)
   ├─ 1e Narrator/NVDA, skalering (T+U)          ──► gate G1
   └─ 1f Playwright/nightly på CI (T)

N2 Sikkerhet & robusthet:  S + K        [parallelt med N1]
   ├─ 2a red team-funn F1,F3,F4,F5,RT-01..06 (S+K)
   ├─ 2b kappløp lås/check_ticket (S+K)
   ├─ 2c ytelse 50k/100k rader + RSS (K)          ──► gate G2
   ├─ 2d HEIC/RAW WIC ekte filer (K+W)
   └─ 2e backup/diagnose/pause modul (K)

N3 AI-kvalitet:         C + M + K       [parallelt med N1]
   ├─ 3a ekte korpus + kalibrering (C)
   ├─ 3b ALGO_VER = 1 frys + migrering (C+K)      ──► gate G3
   ├─ 3c vei A: tract + YuNet + SFace, manifest, installasjonsløft (M+K)
   ├─ 3d øyemodell-avgjørelse (M)                  (evt. Unavailable-default)
   └─ 3e ansiktsanalyse ytelse/bakgrunn (M+K)

N4 V1-fullføring & UI:   U + K + T      [starter ved G1]
   ├─ 4a V1-skjermer mot ekte TauriBridge (U)
   ├─ 4b listAlbums, flere mapper UI, pause, miniatyr i Papirkurv (U+K)
   ├─ 4c språk i skal, onboarding/hjelp (U)
   └─ 4d konformitetsfixture kjerne==mock==skall (T) ──► gate G4

N5 Fullstendig UX & dokumentasjon:  D + U + B + Doc
   ├─ 5a visuelle gates + design-regression (D+T)    ──► gate G5 (best-in-class visuell)
   ├─ 5b BETA.md/WINDOWS-TEST/brukbarhet (B)
   ├─ 5c juridiske/PERSONVERN/CHANGELOG/VEIKART (Doc)
   └─ 5d polish-backlog fra Q lukket                  ──► gate G5

N6 Distribusjon & utgivelse:  R
   ├─ 6a SignPath søknad + policy (R)                 (fallback: usignert, auto)
   ├─ 6b signert workflow + oppdateringsflyt (R)
   ├─ 6c 1.0-utgivelse + sjekksummer + release-notat (R+Doc) ──► gate G6
```

**Sjakter (gates):**

| Gate | Kontorller | Utgangsbetingelse | Vedtaksregel ved «nei» |
|---|---|---|---|
| **G1** M9 Windows | W, T, U | A1–A12 kryss av på ekte Windows | Feil → W/K rectifier, maximal 3 runder; deretter **plan-default** (dokumenter gap i BETA.md) og fortsett |
| **G2** Sikkerhet | S, K | Ingen åpne høye/middels funn; ytelsesbudsjett holdt | Funn som ikke rækt → plan-tro sikring (f.eks. nettverkssperre, karantene-fallback) + logg; aldri svekke test |
| **G3** Kvalitet/modell | C, M | recall ≥ 0,90 på ekte korpus; ALGO_VER fryst; modell innarbeidet | recall under mål → konservative terskler + dokumentert gap; ingen juksing |
| **G4** V1-kobling | U, T | Alle V1-skjermer ekte; ingen UI-hull | UI-hull → U fyller med plan-tro default (LOFT.md/V2), logges |
| **G5** Best-in-class visuell/UI | D, Q, T | §1.2-gates alle grønne | Under klassens beste → Q/D closed polish-backlog-innslag; 3 runder max |
| **G6** Utgivelse | R | Signering (SignPath eller dokumentert usignert), oppdatering, dokumentasjon | SignPath avvist → usignert workflow (plan-fallback), utgivelse fortsetter |

**Looper (bundet):** enhver gate som feiler -> returspor til ansvarlig node med **spesifisert fix + test**; maks 3 runder; senere runder kreves **automatisert fallback + beslutningslogg**. Grafen kan aldri stoppe: ei nøkkel avhenger av et menneskelig svar — owner-elementer (SignPath-søknad, referansemaskin) **følges opp i parallell**, mens grafen kjører plan-defaults.

---

## 4. Beslutningsprotokoll: «alle valg iht plan, uten stopp»

**Hierarki for valg (hver nivå først):**

1. **Eksplisitt plan-regel** (FULLVERDIG-PLAN, MVP-PLAN, CLAUDE.md): alltid fulgt.
2. **Dokumentert beslutning** (MODELLER.md §9 vei A, åpne spørsmål 5–17): følges.
3. **Plan-default** (nedenfor): agenten tar den, logger `beslutt: <valg> | grunn: <plan-sted> | alternativ: <valg>`, og kjører videre.
4. **Agentens faglige vurdering**: kun når ingen 1–3 gjelder; valg må være **utenfor rammen av planen**, muntlig konsistent med den, og loggført med begrunnelse.

**Pre-registrerte defaults (valg som planen forventer, løst uten stopp):**

| Valgsituasjon | Default-valg | Logg-sted |
|---|---|---|
| Referansemaskin ikke tilgjengelig | Bruk `windows-latest` CI + Linux-målinger, merket «ikke fullstendig», BETA.md-notat | Beslutningslogg |
| SignPath avvist/utsetter | Usignert workflow, SmartScreen-forklaring i README | Beslutningslogg |
| Eye-modell ingen verifisert | Funksjonen = «ikke analysert» (`Unavailable`) | Beslutningslogg |
| recall < 0,90 ikke rækt | Konservative terskler + dokumentert gap | Beslutningslogg + KALIBRERING.md |
| UI-hull i V1 | Fyll med LOFT.md/V2-default, ingen placeholder | Beslutningslogg |
| Brukbarhetsfunn «svakt» | Prioriter fix i neste iteration, ikke blokkering | Beslutningslogg |
| Test-flaky / instabil gate | Retries i CI; ved 3 feil → plan-default + merknad om ikke-kjent status | Beslutningslogg |
| Konflikt mellom agent | Orkestrator vurderer, picker plan-tro løsning, aldri stopper grafen | Beslutningslogg |

**Harde sperringer (aldri auto-løftet):** ingen hard sletting uten `Confirmed`; ingen nettverk i analyse; ingen test svekket; ingen ekstern CDN/font; ingen pris/betalingstekst. Dersom en agent ikke klarer å løse noe innen disse, velger den **det sikre, plan-tro alternativet** (karantene, `Unavailable`, dokumentert gap) — ikke en snarvei.

---

## 5. Kvalitetsprotocol for best-in-class (Q/D/T-håndtering)

- **Kontinuerlig komparativ vurdering (Q):** ved hver N5-runde sammenlignes alle screener og flyt med referanse-skjermbilder av Gemini 2 (polish), Duplicate Cleaner Pro (power-features), Czkawka (hastighet). Funn => `polish-backlog` med prioritet; D lukker topp-innslagene før G5.
- **Visuell regression (T+D):** Playwright-skjermbilder (lys/mørk/høykontrast × bred/smal × 100/200 %) mot baseline; ethvert visuelt avvik fører til automatisk gate-feil.
- **Design-system-compliance (D):** ingen heksverdier, ingen nye tokens uten `tokens.css`-eierskap, alt via komponent-API (LOFT.md). `npm run contrast` er hard gate.
- **Tilstandsdekningsliste (U+D):** hver skjerm skal ha: skeleton, tom, feil (med kode), lastet, deaktivert og null-valg-stater. Dette er et best-in-class-krav — ingen «dead» skjermer.
- **Flyt-prøving (T+B):** tastatur-første arbeidsflyt (Enter, piltaster, kortbeslutninger) likestillet med mus; skjermleser-script N1–N13/V1–V13.
- **Ytelse (T):** handlinger p95 < 100 ms, skanning 10 000 < 10 min, oppstart < 1,5 s; målt i ekte Tauri, ikke bare MockBridge.

---

## 6. Kjøring: bookkeeping, grener, integrasjon

- **Én gren per agent-arbeidsområde** (enten egen gren eller fil-eierskap i samme integrasjonsgren, som før: «én fase = én gren og én PR»). For maksimal parallellitet: hver agent arbejder i eget worktree/branch, lever **én PR per fasedel** med skjermbilder ved UI-endring (CLAUDE.md).
- **Orkestrator eier integrasjonsgrenen**: slår sammen i rekkefølge N0→N6, kjører `just check` / `just desktop-check` / `just i18n` / `just third-party-check` / `just bench` på hver integrasjon; rød → autoret return til ansvarlig node (loop, maks 3 runder).
- **Statuslogg (O eier):** ukentlig linje per fase: hva er kryss av, hva er i progress, hva er blocked-og-hvorfor (med default-valg). **Ingen «stopp»-status finnes i loggformatet** — blockede items har alltid en «handling: <default/fix>».
- **Beslutningslogg (O eier):** alle §4-valg, med datering, ansvarlig agent, plan-referanse. Offentlig og transparant (del av ikke-kommersiell linje).
- **DoD-rapport per fase:** gates G1–G6 dokumentert med målinger og bilder.

---

## 7. Tidslinje og belastning (sammenslått med FULLVERDIG-PLAN §11)

| Fase |  uker | Hovedbaner (parallelt der mulig) |
|---|---|---|
| N0 | 1 | O, Doc |
| N1 | 2–6 | W, T (+ K for fix-rounds) |
| N2 | 3–5 | S, K (parallelt med N1) |
| N3 | 4–8 | C, M, K (parallelt med N1) |
| N4 | 7–9 | U, K, T (starter ved G1) |
| N5 | 9–10 | D, U, B, Doc, Q |
| N6 | 11–12+ | R, Doc |

**Kritisk sti:** N0 → N1 → N4 → N5 → N6. Parallelle baner: N2 og N3 med N1. Kjerneavhengighet: N4 trenger N1 (skall), N5 trenger N2–N4, N6 trenger N5 og G5.

**Startoppskrift (nå):** O oppretter statuslogg/beslutningslogg; D+U setter opp visuelle baseliner og polish-backlog (Q); W starter 1a–1c; S starter 2a; C+M starter 3a–3c. Ingen venter på hverandre — alle starter i sine eierområder i dag.

---

## 8. Risiko og sikkerhetssperringer i grafen

| Risiko | Handling i grafen |
|---|---|
| Agent tar feil valg | §4-hierarki + beslutningslogg; valgene er sporbare og reverserbar (grep i logg) |
| Gate-feil stanser arbeidet | Bounded loop (3 runder) + plan-default; ingen gate uten auto-vedtak |
| Sikkerhetsfunksjon svekket for å klare gate | S+T veto; testen som vokter sikkerhet må aldri svekkes (CLAUDE.md) |
| «Best-in-class» fører til over-engineering | Q lukker bare polish-backlog-innslag med plan-fleksibilitet; sikkerhet/ytelse har høyere prioritet |
| Ekte Windows-maskin mangler | W kjører på windows-latest CI + dokumentasjon av gap; referanse-målinger merkes tydelig |
| SignPath-avvisning | Auto-fallback til usignert + dokumentasjon; oppdatering fortsetter via minisign |
| Langvarig integrasjonskonflikt | O eier integrasjonsgrenen og løser konflikter med plan-tro beslutning, aldri med «stopp» |

**Konklusjon:** grafen er en stopp-fri, beslutningsfull maskin: hver fase har én ansvarlig, alle valg har en plan-tro løsning, alle sjakter har et auto-vedtak, og kvaliteten måles mot klassens beste i hvert trinn. Fjell blir ferdig — visuelt, i egenskaper og UI — uten å stoppe for noe valg.
