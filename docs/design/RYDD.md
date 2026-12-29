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

## Fase A: palett, skrift og merke (2026-12-13)

Eiers beslutning 2026-12-13 om å ta de delene som først ble utsatt. Dette erstatter «behold V2-tokens» fra første fase for lys tema.

- **Lys palett** (bare verdiene i `tokens.css` er endret; ingen komponent har egne farger): Papir `#f6f5f1` som bakgrunn, Flate `#ffffff` for kort og felt, Fjord `#0e5a60` som aksent (hover `#0a4549`, tone `#e2efee`), Leire `#a8431f` for fare og «flyttes», Blekk `#16211f` som tekst. Kantlinjer og sidemeny er varme grå (`#e0ddd3`, `#cfcbbf`, `#edebe4`). Alle 273 fargepar består fortsatt `npm run contrast` (lys, mørk, høykontrast).
- **Mørk palett** er det varme motstykket til papirpaletten: flater i mørk brungrå (`#171512` bakgrunn, `#211e1a` kort, `#2a2621` hevet), tekst `#efebe3`, Fjord lysnet til `#74c2c4` som aksent og Leire lysnet til `#f7a285` for fare. Lysheten på flatene er omtrent som før, og kategorifargene i stolpen er uendret. Scenen bak bilder er fortsatt nøytral grå, så fargene i bildene ikke påvirkes.
- **Skrift:** Schibsted Grotesk Variable (OFL-1.1, latin og latin-ext, lokale woff2-filer) til overskrifter, ordmerke og store tall via `--font-display`. Inter beholdes til brødtekst og kontroller. Ingen CDN.
- **Merke:** to fjelltopper, den bakerste halvt gjennomsiktig. Gjelder symbolet i sidemenyen (`Logo.svelte`), nettleserikonet (`fjell.svg`) og appikonene i `desktop/src-tauri/icons` (PNG, ICO, ICNS, generert fra `docs/design/merke/app-icon.svg`). ICO-filen er laget med Pillow fra ett 256 px-motiv; den håndtegnede `app-icon-small.svg` for 16–32 px er ikke brukt i ICO ennå.
- Navnet «Fjell» står uendret i installasjonsprogram og produktnavn; ikonet i installasjonsprogrammet følger `icons/`.

## Fase B: Gjennomgang

- `CategoryTabs.svelte`: kategorivalg øverst i Gjennomgang (Eksakte duplikater, Like bilder, Uskarpe, Skjermbilder, Serier, Regelforslag) med ikon, navn og antall fra `getState().perKind`. Hver kategori er en egen rute, så komponenten er `nav` med `aria-current="page"`, ikke ARIA-faner. Antallet vises bare når tallet er kjent. Under 40 rem beholderbredde er valgene et rutenett med tre felt per rad (ikon og antall over navnet). Raden ruller aldri sidelengs, fordi valgene skal være synlige også ved 200 % skalering.
- Gruppevisningen (`Group.svelte`) viser «Gruppe n av N» og «m igjen» med fremdriftslinje (`<progress>`), og hvert bilde har et merke med ikon og tekst: «Beholdes» eller «Flyttes til papirkurv». Farge alene bærer aldri betydningen.
- Standard er uendret: beste bilde beholdes, resten flyttes. Under hvert bilde kan brukeren bytte mellom «Behold dette» og «Flytt dette». Valget er lokalt i skjermen og endrer ingenting før «Behold dette, flytt N til papirkurv» trykkes. «Bruk anbefaling» tilbakestiller merkene.
- Ved bekreftelse avgjøres bilder merket «behold» først (`decide(..., "keep")`), deretter flyttes resten til papirkurven (`decide(..., "trash")`). Da tar én «Angre» tilbake flyttingen. Keeperen er alltid blant de beholdte, så minst ett bilde blir igjen, og beskyttede bilder flyttes aldri. Reglene i `CLAUDE.md` om trygg sletting er uendret: ingen ny slettesti, ingen svekkede tester.
- «Hopp over» går til neste gruppe uten å bestemme noe; etter en ferdig gruppe finnes «Neste gruppe».
- Rene hjelpefunksjoner (`groupProgress`, `nextGroupId`, `movableExcept`, `keptMarked`, `movedBytes`) ligger i `groupState.ts` og er enhetstestet.

## Fase C: detaljpanel

- Kjernen: ny lesemetode `FjellApi::asset_details(ids)` (maks 50 per kall, ukjente id-er hoppes over) med typen `AssetDetail` (`model::search`) og oppslaget `store::search::asset_details_on`. Samme kolonner og sti-oppdeling som søket, på den skrivebeskyttede tilkoblingen. Beskrevet i `docs/mvp/ARKITEKTUR.md`; ingen nye modulkanter.
- Skallet: appkommandoen `get_asset_details` (ingen ny Tauri-tillatelse). Frontend: `CoreBridge.getAssetDetails`, `MockBridge` og `TauriBridge`.
- Gruppevisningen viser filnavn, mappe («Mappe: …»), dato («Tatt …») og oppløsning («4 000 × 3 000 piksler») per bilde i detaljpanelet, før størrelse og begrunnelse. Felt som mangler (dato 0, oppløsning 0 × 0, tomt navn) hoppes over; får vi ikke svar, vises panelet som før.
- Personvern: navn og mappe er bildets sti. De hentes lokalt fra indeksen, vises bare i appen og forlater aldri maskinen. Ingen nye nettverkskall, ingenting i logg eller diagnose, `nonet`-testene er uendret.
- Skarphet vises ikke: kjernen har ingen skarphetsverdi brukeren kan forstå (se `docs/mvp/ARKITEKTUR.md` om uskarphet), og et tall uten forklaring ville vært verre enn ingenting.
- Ikke speilet i `fjell-ffi` (`NOT_MIRRORED_API`) før mobilskjermen bygges.

## Smal topp

- Under 640 CSS-px (40 rem) er toppmenyen to rader: merke, «Installer på PC» (bare på nettsiden) og hurtigtastknappen øverst, de fem valgene med ikon over etikett under. I 390 px er toppen ca. 95 px høy (før ca. 205 px). Får ikke valgene plass, som i 320 px, brytes de til en rad til; siden ruller aldri sidelengs.
- Hurtigtastknappen viser bare ikonet der, men beholder navnet «Hurtigtaster» for skjermlesere. Notatet «For Windows 10 og 11» vises bare i sidemenyen (≥ 900 px).
- DOM-rekkefølgen er uendret, så tabulatorrekkefølgen er merke, valg, knapper: i smal bredde kommer knappene øverst til høyre etter valgene.

## Demo-merking på nettsiden

- Nettsiden viser oppdiktede data (`MockBridge`). `App.svelte` viser derfor «Demo» ved navnet og meldingen `demo.note` på Hjem og i oppstarten når `isDesktopApp()` er usann. Appen på PC-en viser ingen av delene.
- Under 360 CSS-px skjules merket av plasshensyn; meldingen står fortsatt.

## Rask opprydding i smale vinduer

- Knapperaden (`.actions` i `Cards.svelte`) er `position: sticky` mot nedre vinduskant. Er kortet høyere enn vinduet, ligger den over innholdet med scenens bakgrunn, og resten nås ved å rulle. Fokuserbare elementer i forklaringen har `scroll-margin`, så de ikke havner bak raden.
- Under 900 CSS-px regnes bildehøyden ut fra vindushøyden (`svh`), lavere når kortet har en forklaring, og aldri under 10 rem. Fra 900 px er bildehøyden uendret.

## Ikke i denne fasen

- Tall i prototypen (934 MB, 305 bilder) var illustrative.

## Verifisering

Se PR-beskrivelsen: «kjørt og grønt», «kun Linux» og «ikke verifisert». Narrator og NVDA må testes manuelt for hoppmenyen i Innstillinger og for tilbakelenkene (`docs/BETA.md`).
