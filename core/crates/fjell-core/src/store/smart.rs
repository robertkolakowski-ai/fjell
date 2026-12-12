//! Lagring av lokale beskrivelser (store, L1). Eier tabellen `asset_caption` (migrering 7, docs/v1/SMARTSOK.md).
//!
//! Avhenger av: `super` (`Store`), `crate::model`. Grensesnitt: `Store::smart_pending`, `smart_put`, `smart_clear`,
//! `smart_stats`. Kjernen vet ikke hvem som har laget beskrivelsen eller hvordan: den lagrer og søker bare i tekst.
//! Ingen nettverk, ingen plattformkode. Originalfiler og bildenes tilstand røres aldri.

use super::{Store, StoreError};
use crate::model::{AssetId, SmartStats};
use rusqlite::params;

/// Øvre grense per felt (tegn). Beskyttelse mot en tjeneste som svarer med mye mer enn avtalt.
pub const MAX_CAPTION_CHARS: usize = 400;
pub const MAX_KEYWORDS_CHARS: usize = 400;

fn clip(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect()
}

impl Store {
    /// Aktive bilder uten beskrivelse, nyeste først (`limit` stykker).
    pub fn smart_pending(&self, limit: u32) -> Result<Vec<AssetId>, StoreError> {
        let mut st = self.conn.prepare_cached(
            "SELECT a.id FROM asset a \
             WHERE a.state = 0 AND NOT EXISTS (SELECT 1 FROM asset_caption c WHERE c.asset_id = a.id) \
             ORDER BY a.created_at DESC, a.id DESC LIMIT ?1",
        )?;
        let ids = st
            .query_map([limit], |r| Ok(AssetId(r.get::<_, i64>(0)? as u64)))?
            .collect::<Result<_, _>>()?;
        Ok(ids)
    }

    /// Lagrer (eller erstatter) beskrivelsen. Tomme felt er lov: det betyr «behandlet, ingenting å si» og hindrer at
    /// bildet sendes på nytt. Ukjent eller ikke-aktivt bilde gir `false` og endrer ingenting.
    pub fn smart_put(
        &self,
        id: AssetId,
        caption: &str,
        keywords: &str,
        provider: &str,
        now: i64,
    ) -> Result<bool, StoreError> {
        let caption = clip(caption, MAX_CAPTION_CHARS);
        let keywords = clip(keywords, MAX_KEYWORDS_CHARS);
        let text = format!("{caption} {keywords}").trim().to_lowercase();
        let n = self.conn.execute(
            "INSERT INTO asset_caption(asset_id, caption, keywords, search_text, provider, created_at) \
             SELECT a.id, ?2, ?3, ?4, ?5, ?6 FROM asset a WHERE a.id = ?1 AND a.state = 0 \
             ON CONFLICT(asset_id) DO UPDATE SET caption = excluded.caption, keywords = excluded.keywords, \
                 search_text = excluded.search_text, provider = excluded.provider, created_at = excluded.created_at",
            params![id.0 as i64, caption, keywords, text, provider, now],
        )?;
        Ok(n > 0)
    }

    /// Sletter alle beskrivelser. Gir antall slettede rader.
    pub fn smart_clear(&self) -> Result<u64, StoreError> {
        Ok(self.conn.execute("DELETE FROM asset_caption", [])? as u64)
    }

    pub fn smart_stats(&self) -> Result<SmartStats, StoreError> {
        let described: i64 = self.conn.query_row(
            "SELECT count(*) FROM asset_caption c JOIN asset a ON a.id = c.asset_id WHERE a.state = 0",
            [],
            |r| r.get(0),
        )?;
        let eligible: i64 =
            self.conn
                .query_row("SELECT count(*) FROM asset WHERE state = 0", [], |r| {
                    r.get(0)
                })?;
        Ok(SmartStats {
            described: described as u64,
            eligible: eligible as u64,
        })
    }
}
