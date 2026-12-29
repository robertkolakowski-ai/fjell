# Lokalt søk på metadata (V1, punkt 10 del 1)

Søkefeltet under **Søk** i sidemenyen finner bilder i indeksen på **filnavn, mappe, dato/periode, type og kamera-EXIF**.
Alt skjer lokalt: søket går mot indeksen i kjernen, ingenting sendes ut, og ingenting endres. Treffene vises som et enkelt
rutenett med miniatyrer. Et treff åpnes i stor visning (`screens/SearchViewer.svelte`) med metadata og Forrige/Neste gjennom treffene som er hentet. «Se i Gjennomgang» finner det åpne forslaget for bildet (`reviewRoute` i `searchFlow.ts`) og går til gruppen, serien eller kategorien; har bildet ingen åpne forslag, sier visningen fra. Over treffene velges rekkefølgen (nyeste, eldste eller største først); den blir stående ved «Nullstill». Fra Søk kan man bare se; sletting skjer i Gjennomgang med de vanlige bekreftelsene og angre.

Søk på innholdet i bildene med vanlig språk er klargjort som en **valgfri skyanalyse** (av som standard), se [SMARTSOK.md](SMARTSOK.md): da søker tekstfeltet også i lagrede beskrivelser. Lokal semantisk søkemodell (V3) er ikke bygget.

## Kontrakt

| Lag | Hva |
|---|---|
| `model::search` | `SearchSpec`, `SearchHit`, `SearchPage`, `SearchSort`, `SearchKind` (`duplicate`, `blurry`, `screenshot`, `series`). Rene typer. |
| `store::search` | `search_on(conn, &spec)` og `Store::search`. Bare `SELECT`, ingen skriving. Migrering 6 (`006_search_index.sql`) legger til indeksen `idx_asset_state_created(state, created_at)`; ellers er skjemaet uendret. |
| `api` | `FjellApi::search(spec)`. Standardimplementasjon (mocken `MemApi`) gir ingen treff; `Fjell` leser via egen skrivebeskyttet tilkobling, så skanning ikke blokkeres. |
| skall | `search_photos` (Tauri-kommando), `SearchQueryDto`/`SearchPageDto` (camelCase). Ingen nye rettigheter (`capabilities/default.json` er uendret). |
| frontend | `CoreBridge.searchPhotos`, `MockBridge` (`mock-search.ts`), skjermen `screens/Search.svelte`, flyt i `searchFlow.ts`. |

Ikke med i UniFFI-flaten (`fjell-ffi`) ennå: mobil kommer etter MVP.

## Semantikk

- **Tekst:** ord adskilt med mellomrom, alle må finnes i filnavn eller mappe (utledet av `asset.source_id`), eller i bildets lagrede beskrivelse hvis skyanalysen er brukt (SMARTSOK.md). Store og små bokstaver er like,
  også for æ, ø og å. `%` og `_` er vanlige tegn.
- **Periode:** et ord på formen `2024` eller `2024-07` leses som periode (UTC) i stedet for tekst. I tillegg kan `from`/`to` (Unix-sekunder) settes.
  Tidspunktet er `asset.created_at`.
- **Type:** `duplicate` = medlem av en eksakt- eller visuell gruppe, `series` = medlem av en serie, `blurry` og `screenshot` = forslag som ikke er avvist.
- **Kamera:** `true` = `has_camera_exif = 1`, `false` = `0`. Ukjent (`NULL`) treffer verken `true` eller `false`.
  Indeksen har ikke kameramerke eller -modell, bare om kamera-EXIF finnes; søk på merke krever at skanningen først lagrer det.
- Bare aktive bilder (ikke «Nylig slettet»). Nyest først er standard; `sort` kan også være `oldest` eller `largest` (`SearchSort`). Like verdier skilles på id. Maks 200 per side (standard 60). Antall treff telles til 5 000 (`totalCapped`).

## Ytelse

Standardvisning, periode og store typer: indeksskanning i rekkefølge som stopper etter taket. Tekst og kamera: ett pass over `asset` uten sortering i SQL (haug med de `offset + limit` første i valgt rekkefølge). Størst først bruker `idx_asset_bytes` fra migrering 1, så skjemaet er uendret; med periode brukes ett pass i stedet. Små typer drives fra typekilden. Typekolonner hentes bare for sidens rader.
Budsjett: **< 10 ms p95 på 50 000 rader** (`store::search_tests::perf_50k_rows_within_budget`, og `just bench`: «søk på N bilder»). Målt på delt Linux-maskin: samlet p95 ca. 9 ms i bench, standardvisning ca. 1 ms, tekstsøk 6–8 ms, typen «duplikater» opptil ca. 11 ms ved høy belastning (vurderes på nytt på Windows).

## Konformitet

`core/crates/fjell-core/src/api/fjell_v1_tests/conformance_search.json` kjøres mot ekte indeks (`fjell_v1_tests/search.rs`) og mot
`MockBridge` (`desktop/src/bridge/search.test.ts`). Kjernen er sannheten; avviker mocken, rettes mocken.

## Hurtigtast

Ingen. Søk har ingen egen hurtigtast, så `shortcuts.test.ts` er uendret.
