# Søk med vanlig språk: valgfri skyanalyse (V1, punkt 10 del 2)

**Eierbeslutning 2026-12-12.** Fjell kan be en skytjeneste beskrive bildene, og så søker du lokalt i beskrivelsene (som «hund på stranda»).
Funksjonen er **av som standard**. I standardmodus forlater ingenting maskinen, og `nonet`-testene gjelder uendret. Personvernteksten
står i [PERSONVERN.md](../PERSONVERN.md) (seksjonen «Søk med vanlig språk (valgfri skyanalyse)»), arkitekturen i
[mvp/ARKITEKTUR.md](../mvp/ARKITEKTUR.md). Dette er en klargjøring: eieren legger inn API-nøkkelen selv etterpå.

## Hvor eieren legger inn nøkkelen

**Innstillinger → kortet «Søk med vanlig språk (valgfritt)» → feltet «API-nøkkel fra Anthropic» → «Lagre nøkkel».** Deretter «På» og ja i
samtykkedialogen. Nøkkelen lagres i `smart-key.txt` i appens datamappe (utenfor indeksen), vises aldri igjen og sendes aldri til grensesnittet.

## Flyt

1. Ingen nøkkel: av/på er låst, funksjonen er forklart som av.
2. Nøkkel lagret: «På» åpner samtykkedialogen (hva som sendes, hva som aldri sendes, hva som lagres, kostnad og grense, hvordan man slår av).
3. Ja: skallet slår på (`smart_set_enabled(true, consent=true)`) og starter bakgrunnsjobben. Nei eller Esc: ingenting endres.
4. Jobben tar ett bilde om gangen (nyeste først, de som mangler beskrivelse), henter miniatyren (256 px, JPEG uten EXIF), spør tjenesten, lagrer svaret
   i indeksen, venter litt, og tar neste. Den stopper ved avbryt, avslått funksjon, fjernet nøkkel, feil fra tjenesten eller grensen på 200 bilder per økt.
5. Søk (`Søk`-skjermen) finner nå bilder på ord i beskrivelsen i tillegg til filnavn og mappe. Selve søket er lokalt og uendret.
6. «Slett beskrivelsene» tømmer `asset_caption` etter bekreftelse. Bildene røres aldri.

## Kontrakt

| Lag | Hva |
|---|---|
| `store` | Migrering 7 `007_smart_caption.sql`: `asset_caption(asset_id, caption, keywords, search_text, provider, created_at)`. `store::smart`: `smart_pending`, `smart_put` (felt kuttes til 400 tegn, tomt = «behandlet»), `smart_clear`, `smart_stats`. `store::search` søker også i `search_text` (små bokstaver, `instr`). |
| `api` | `FjellApi::smart_pending/smart_put/smart_clear/smart_stats` (standard i mocken: ingenting). Ikke i UniFFI-flaten (`NOT_MIRRORED_API`). Kjernen vet ikke hvem som lager tekstene. |
| `fjell-smartnet` | Én funksjon, `post_messages(key, body)`, til den faste adressen `https://api.anthropic.com/v1/messages` (`https_only`, ingen omdirigering, 30 s tidsavbrudd). Eneste crate med nettkode. |
| skall | `shell/src/smart.rs`: `Describer` (trait), `AnthropicDescriber` (bygger forespørselen, leser svaret strengt), `SmartState`, bakgrunnsjobb, nøkkelfil, `SmartStatusDto`. Kommandoene `smart_status`, `smart_set_key`, `smart_clear_key`, `smart_set_enabled`, `smart_start`, `smart_cancel`, `smart_delete_descriptions`. Valget «på» lagres i `shell.json` (`smart`, standard av). |
| frontend | `CoreBridge.smart*`, `MockBridge` med falsk leverandør (`mock-smart.ts`, ingen nettkall), `screens/SettingsSmart.svelte`, `SmartConsent.svelte`, flyt i `smartFlow.ts`. |

## Leverandøren

Anthropic Claude via Messages API (`POST /v1/messages`, headerne `x-api-key` og `anthropic-version: 2026-10-21`), modell **`claude-haiku-5-5`** (konstanten
`MODEL` i `smart.rs`). Forespørselen: ett bilde (`image`, base64 JPEG) og én fast instruksjon som ber om JSON `{caption, keywords}` på norsk bokmål eller engelsk
etter appspråket; `output_config.effort = low`, `max_tokens = 1024`. Rust har ingen offisiell Anthropic-SDK, så forespørselen er rå HTTP. Svaret leses strengt (to
kjente felt, høyst 12 nøkkelord); avslag (`stop_reason = refusal`) lagres som tomt og forsøkes ikke på nytt; tre uforståelige svar på rad stopper jobben.
Byttes leverandør, implementeres `Describer` på nytt (og `fjell-smartnet` får sin egen adresse); resten av kjeden er uendret.

## Ikke verifisert

- Ingen ekte kall er gjort (ingen nøkkel i utviklingsmiljøet). Forespørselsformen og modell-ID er tatt fra Anthropics dokumentasjon, men første ekte kall må kontrolleres av eieren: legg inn nøkkelen, slå på, og se at «N av M bilder har fått beskrivelse» øker og at Søk finner et ord fra en beskrivelse.
- Windows: `fjell-desktop` (Tauri-limet) kompilerer ikke på Linux-miljøet; kommandoene er verifisert gjennom `fjell-shell` og kommandolagstesten, ikke bygget.
- Nøkkelen ligger i klartekst i datamappen. Windows Credential Manager/DPAPI er ikke brukt (ingen avhengighet for det finnes i prosjektet, og det kan ikke prøves på Linux). Neste steg hvis eieren ønsker det.
- Ytelse: tekstsøk i kjernen er målt til p95 ca. 8,7 ms på 50 000 rader når hvert tiende bilde har beskrivelse. Er alle 50 000 beskrevet, er verste tilfelle 9 til 17 ms på den belastede utviklingsmaskinen (to skanninger, filnavn og beskrivelse). Med grensen på 200 bilder per økt tar det mange økter å nå dette.
