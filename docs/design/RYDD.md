# Rydd: navn og enklere navigasjon

Status: fase 1 av designforslaget «Rydd» (se artefakten «Rydd – nytt design»). Bygger videre på V2 («Blåtime», `docs/design/V2.md`). Ingen endring i tokens, farger eller skrift, og ingen endring i sletting, karantene eller personvern (CLAUDE.md «Ufravikelig»).

## Beslutninger (eier, 2026-12-13)

1. **Retning:** behold V2-tokens (`tokens.css`, Inter, skifer-paletten). Det varme papir-uttrykket og Schibsted Grotesk i forslaget er ikke tatt inn; det ville kreve ny fontbundling (OFL), ny kontrastkjøring og nye skjermbilder.
2. **Navn:** synlig navn er «Rydd» (nettadressen er rydd.kolakowski.no). Navnet ligger i `app.name` og i brukertekstene i `i18n/*.json`. Repo, crates, installer, produktnavn i Tauri, oppdateringskanal og karantenemappen (`.fjell-karantene`) heter fortsatt Fjell. Et fullt navnebytte er en egen oppgave.
3. **Navigasjon:** fem valg i stedet for sju. Personer og Regler er flyttet under Innstillinger.

## Hva som er endret

- `router.ts`: `NAV_ROUTES` = Hjem, Gjennomgang, Søk, Papirkurv, Innstillinger. `#/people` og `#/rules` finnes som før (dype lenker, e2e, oversiktspanelet), men markerer Innstillinger i menyen.
- Personer og Regler har tilbakelenke «Tilbake til Innstillinger». Dokumenttittelen følger skjermen.
- Innstillinger er delt i fem seksjoner med overskrift: Generelt, Forslag, Personer og regler, Data og personvern, Oppdateringer. En hoppmeny øverst (knapper, ikke ankerlenker, fordi hash-ruteren ellers ville tolket dem som rutebytte) flytter fokus og rulling til seksjonen; rulling er av ved redusert bevegelse.
- Nye kort i «Personer og regler» med forklaring, teller og lenke. Tellerne hentes fra `getDashboard` når Innstillinger åpnes og vises bare når de er over 0. Menyen henter dem ikke lenger.

## Fase B: Gjennomgang

- `CategoryTabs.svelte`: kategorivalg øverst i Gjennomgang (Eksakte duplikater, Like bilder, Uskarpe, Skjermbilder, Serier, Regelforslag) med ikon, navn og antall fra `getState().perKind`. Hver kategori er en egen rute, så komponenten er `nav` med `aria-current="page"`, ikke ARIA-faner. Antallet vises bare når tallet er kjent.
- Gruppevisningen (`Group.svelte`) viser «Gruppe n av N» og «m igjen» med fremdriftslinje (`<progress>`), og hvert bilde har et merke med ikon og tekst: «Beholdes» eller «Flyttes til papirkurv». Farge alene bærer aldri betydningen.
- Standard er uendret: beste bilde beholdes, resten flyttes. Under hvert bilde kan brukeren bytte mellom «Behold dette» og «Flytt dette». Valget er lokalt i skjermen og endrer ingenting før «Behold dette, flytt N til papirkurv» trykkes. «Bruk anbefaling» tilbakestiller merkene.
- Ved bekreftelse avgjøres bilder merket «behold» først (`decide(..., "keep")`), deretter flyttes resten til papirkurven (`decide(..., "trash")`). Da tar én «Angre» tilbake flyttingen. Keeperen er alltid blant de beholdte, så minst ett bilde blir igjen, og beskyttede bilder flyttes aldri. Reglene i `CLAUDE.md` om trygg sletting er uendret: ingen ny slettesti, ingen svekkede tester.
- «Hopp over» går til neste gruppe uten å bestemme noe; etter en ferdig gruppe finnes «Neste gruppe».
- Rene hjelpefunksjoner (`groupProgress`, `nextGroupId`, `movableExcept`, `keptMarked`, `movedBytes`) ligger i `groupState.ts` og er enhetstestet.

## Ikke i denne fasen

- Varm papir-palett, Schibsted Grotesk og nytt merke (to fjelltopper). V2-merket beholdes.
- Detaljpanel med filnavn, mappe, dato og oppløsning: kjernen leverer ikke disse feltene til kortene (V2 del 11), så det krever en egen kjernefase.
- Tall i prototypen (934 MB, 305 bilder) var illustrative.

## Verifisering

Se PR-beskrivelsen: «kjørt og grønt», «kun Linux» og «ikke verifisert». Narrator og NVDA må testes manuelt for hoppmenyen i Innstillinger og for tilbakelenkene (`docs/BETA.md`).
