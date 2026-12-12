-- Migrering 7: lokale beskrivelser til søk med vanlig språk (docs/v1/SMARTSOK.md).
-- Én rad per bilde: kort beskrivelse og nøkkelord fra en valgfri skytjeneste, lagret bare her i indeksen.
-- Avledede data (ingen originalfil røres); kan slettes helt uten at noe annet endres (`smart_clear`).
-- `search_text` = beskrivelse + mellomrom + nøkkelord, det søket leser.
CREATE TABLE asset_caption (
    asset_id    INTEGER PRIMARY KEY REFERENCES asset(id),
    caption     TEXT    NOT NULL,
    keywords    TEXT    NOT NULL,
    search_text TEXT    NOT NULL,
    provider    TEXT    NOT NULL,
    created_at  INTEGER NOT NULL
);
