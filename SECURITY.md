# Sikkerhet i Fjell

Fjell er en ikke-kommersiell, gratis app som opererer direkte på biblioteket ditt. Sikkerhet handler om å
 aldri miste et bilde du bryr deg om. Det er derfor sikkerhetsmodellen er en hard grense i koden:

- **Sletting går alltid via papirkurv** (30 dager, konfigurerbart). Ingenting slettes permanent uten
  eksplisitt bekreftelse, og alt kan angres.
- **Originalfiler endres aldri.** De flyttes til en karantene som bare forlates ved «Tøm» med bekreftelse.
- **Ingen nettverk i analysen i standardmodus.** Bilder, stier og metadata forlater da aldri maskinen. Det eneste nettverkskallet
  er oppdateringssjekken, som kjører ved oppstart (på som standard, kan slås av). Unntaket er den valgfrie skyanalysen i Søk:
  den er av som standard, krever nøkkel og samtykke, og sender nedskalerte kopier til en skytjeneste.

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
