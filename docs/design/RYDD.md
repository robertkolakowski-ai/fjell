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

## Fase C: detaljpanel

- Kjernen: ny lesemetode `FjellApi::asset_details(ids)` (maks 50 per kall, ukjente id-er hoppes over) med typen `AssetDetail` (`model::search`) og oppslaget `store::search::asset_details_on`. Samme kolonner og sti-oppdeling som søket, på den skrivebeskyttede tilkoblingen. Beskrevet i `docs/mvp/ARKITEKTUR.md`; ingen nye modulkanter.
- Skallet: appkommandoen `get_asset_details` (ingen ny Tauri-tillatelse). Frontend: `CoreBridge.getAssetDetails`, `MockBridge` og `TauriBridge`.
- Gruppevisningen viser filnavn, mappe («Mappe: …»), dato («Tatt …») og oppløsning («4 000 × 3 000 piksler») per bilde i detaljpanelet, før størrelse og begrunnelse. Felt som mangler (dato 0, oppløsning 0 × 0, tomt navn) hoppes over; får vi ikke svar, vises panelet som før.
- Personvern: navn og mappe er bildets sti. De hentes lokalt fra indeksen, vises bare i appen og forlater aldri maskinen. Ingen nye nettverkskall, ingenting i logg eller diagnose, `nonet`-testene er uendret.
- Skarphet vises ikke: kjernen har ingen skarphetsverdi brukeren kan forstå (se `docs/mvp/ARKITEKTUR.md` om uskarphet), og et tall uten forklaring ville vært verre enn ingenting.
- Ikke speilet i `fjell-ffi` (`NOT_MIRRORED_API`) før mobilskjermen bygges.

## Ikke i denne fasen

- Varm papir-palett, Schibsted Grotesk og nytt merke (to fjelltopper). V2-merket beholdes.
- Kategorifaner i Gjennomgang og «én gruppe om gangen» med Beholdes/Flyttes-merker utover det V2 har.
- Tall i prototypen (934 MB, 305 bilder) var illustrative.

## Verifisering

Se PR-beskrivelsen: «kjørt og grønt», «kun Linux» og «ikke verifisert». Narrator og NVDA må testes manuelt for hoppmenyen i Innstillinger og for tilbakelenkene (`docs/BETA.md`).
