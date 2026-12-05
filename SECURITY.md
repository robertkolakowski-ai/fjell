# Sikkerhet i Fjell

Fjell er en ikke-kommersiell, gratis app som opererer direkte på biblioteket ditt. Sikkerhet handler om å
 aldri miste et bilde du bryr deg om. Det er derfor sikkerhetsmodellen er en hard grense i koden:

- **Sletting går alltid via papirkurv** (30 dager, konfigurerbart). Ingenting slettes permanent uten
  eksplisitt bekreftelse, og alt kan angres.
- **Originalfiler endres aldri.** De flyttes til en karantene som bare forlates ved «Tøm» med bekreftelse.
- **Ingen nettverk i analysen.** Bilder, stier og metadata forlater aldri maskinen. Den eneste nettverkskallen
  er oppdateringssjekken, som er brukerstyrt og av som standard.
- **Modeller lastes og kjøres lokalt.** Ansikts/øye-modeller (vei A, tract) lastes fra `<app-data>/models/`,
  verifiseres med BLAKE3-hash og lisenssjekk før noe kjøres, og ingen nettverkkall skjer ved lastning.
  Når ingen modell finnes, svarer analysen «ikke analysert» (Unavailable) — **aldri falske «ingen funn»**
  (safe default, se `docs/v1/MODELLER.md`).

## Sjekkliste for bidragsytere

- Ikke legg til hard sletting, nettverkskall i analysen, eksterne CDN-er/fonter, eller telemetri uten
  eksplisitt beslutning (se `CLAUDE.md` og `docs/FULLVERDIG-PLAN.md` §1).
- Beskytt sikkerhetskrokene med typer (`Confirmed`, `PurgeTicket`, `PermanentAck`) og tester — **svekk aldri
  en test som vokter dem**.
- Utfør `just check`, `just desktop-check`, `just i18n`, `just third-party-check` før hver endring.

## Sikkerhetsfunn

Sikkerhetsfunn rapporteres til eieren via GitHub Issues (privat hvis ønsket) med merket `security`.
Gjerne med: beskrivelse, hvordan det kan gjentas, og impact. Ikke publisere eksploitering-detailer
i offentlige issuer uten avtale.

Se `docs/redteam/SAMMENLIGNING.md` for den siste kjente sikkerhetsgjennomgangen og status på funnene.
