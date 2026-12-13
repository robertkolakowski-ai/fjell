//! Modul `store` (L1). Se docs/mvp/ARKITEKTUR.md del 2 og 3.
//!
//! Avhenger av: model (ingen andre moduler).
//! Grensesnitt (hovedpunkter):
//! - `Store::open(path)` / `Store::open_in_memory()`: åpner, setter WAL og migrerer via `PRAGMA user_version`.
//! - `Store::schema_dump()`: sortert dump av `sqlite_master` (brukes av migreringstesten K6-1).
//! - `migrate::MIGRATIONS` / `migrate::migrate_to`: migreringene som SQL-filer (`NNN_*.sql`).
//! - Skriver er én tilkobling (`Store`), lesing bruker egen tilkobling (`Store::reader`).
//!
//! Status (M1): skjema og migrering 1 med triggere.
//! Status (M4, undermoduler `index`, `groups`, `cards`): K6-delene indekseringen trenger (`upsert_assets`,
//! `work_set`, `put_fingerprints`, `index_rows`), utskifting av grupper/forslag og kortspørringer.
//! Status (V1-kontrakt): migrering 5 (`005_v1.sql`) og undermodulene `protection`, `series`, `people`,
//! `suggest_rules` (forslagsregler; keeper-reglene ligger i `rules`), `dashboard` (én eier hver, docs/v1/V1-PLAN.md). `migrate_to` slår av `foreign_keys` rundt tabellomskriving.
//! Status (M3, undermodul `ops`): trygg sletting. `apply_batch` (én transaksjon per batch), `undo_top`,
//! `reconcile_removed`, lesespørringer for plan/utløp/oppsummering.

mod backup;
mod cards;
mod dashboard;
mod groups;
mod index;
#[cfg(test)]
mod index_tests;
mod migrate;
#[cfg(test)]
mod migrate_tests;
mod ops;
mod ops_read;
#[cfg(test)]
mod ops_tests;
mod people;
#[cfg(test)]
mod perf_tests;
mod protection;
mod reconcile;
mod rules;
mod search;
#[cfg(test)]
mod search_tests;
mod series;
mod smart;
mod suggest_rules;
mod verify;

use rusqlite::{Connection, OpenFlags};
use std::path::{Path, PathBuf};

pub use cards::{CardRow, SuggestionRow};
pub use groups::{plan_grouping, GroupSpec, GroupingPlan, GroupingStats, LoneSuggestion};
pub use index::{
    index_rows_on, FingerprintRow, HashRow, IndexRow, UpsertStats, WorkItem, MAX_FAILS,
};
pub use migrate::{migrate_to, MIGRATIONS};
pub use ops::{BatchSpec, Cause, RowOp, UndoResult};
pub use ops_read::{AssetRow, PendingSuggestion};
pub use people::{AssignSlot, FaceRow, PersonRow};
pub use rules::{rule_groups_on, setting_on, source_ids_on, RuleGroupRow, KEEPER_RULES_KEY};
pub use search::{asset_details_on, search_on};
pub use series::{eye_results_on, SeriesMemberRow, SeriesMemberSpec, SeriesSpec, SeriesStats};
pub use suggest_rules::RuleRow;

/// Feil fra lagringslaget.
#[derive(Debug)]
pub enum StoreError {
    Sqlite(rusqlite::Error),
    /// Databasen har nyere skjemaversjon enn denne kjernen kjenner.
    TooNew {
        found: u32,
        supported: u32,
    },
    /// Raden var ikke i forventet tilstand inne i transaksjonen (batchen er rullet tilbake).
    Conflict(crate::model::AssetId),
    /// `foreign_key_check` fant brudd etter en migrering (migreringen er rullet tilbake).
    ForeignKey {
        table: String,
    },
}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        StoreError::Sqlite(e)
    }
}

impl std::fmt::Display for StoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            StoreError::Sqlite(e) => write!(f, "sqlite: {e}"),
            StoreError::TooNew { found, supported } => {
                write!(f, "skjemaversjon {found} er nyere enn støttet {supported}")
            }
            StoreError::Conflict(id) => write!(f, "uventet tilstand for bilde {}", id.0),
            StoreError::ForeignKey { table } => {
                write!(f, "fremmednøkkelbrudd i {table} etter migrering")
            }
        }
    }
}

impl std::error::Error for StoreError {}

/// Indeksen. Eier den ene skrivetilkoblingen.
pub struct Store {
    conn: Connection,
    path: Option<PathBuf>,
    /// Økes av alt som endrer tilstand eller grupper (se `change_counter`).
    generation: u64,
}

impl Store {
    /// Åpner (og oppretter) databasen på `path`, aktiverer WAL og migrerer til nyeste versjon.
    pub fn open(path: &Path) -> Result<Store, StoreError> {
        let conn = Connection::open(path)?;
        Self::init(conn, Some(path.to_path_buf()))
    }

    /// Database i minnet (tester). Ingen WAL, ingen separat lesetilkobling.
    pub fn open_in_memory() -> Result<Store, StoreError> {
        Self::init(Connection::open_in_memory()?, None)
    }

    fn init(mut conn: Connection, path: Option<PathBuf>) -> Result<Store, StoreError> {
        if path.is_some() {
            // `journal_mode` returnerer en rad, så den må leses.
            conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
            conn.pragma_update(None, "synchronous", "NORMAL")?;
        }
        conn.pragma_update(None, "foreign_keys", true)?;
        migrate_to(&mut conn, MIGRATIONS.len() as u32)?;
        Ok(Store {
            conn,
            path,
            generation: 0,
        })
    }

    /// Skrivetilkoblingen (kun brukt fra denne modulen og tester).
    #[cfg(test)]
    pub(crate) fn conn(&self) -> &Connection {
        &self.conn
    }

    /// Tilkoblingen til rene lesespørringer utenfor `store` (`storage`). Kallere skriver aldri via den.
    pub(crate) fn read_conn(&self) -> &Connection {
        &self.conn
    }

    /// Egen skrivebeskyttet tilkobling for lesing (blokkeres ikke av skriver i WAL). `None` for minnedatabase.
    pub fn reader(&self) -> Result<Option<Connection>, StoreError> {
        match &self.path {
            None => Ok(None),
            Some(p) => {
                let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
                Ok(Some(Connection::open_with_flags(p, flags)?))
            }
        }
    }

    /// Monoton teller som økes av alt som endrer bilders tilstand eller grupper/forslag (trash, angre,
    /// avstemming, keeper-valg, `apply_plan`). Skanningens egne skrivinger (rader, hasher, fingeravtrykk)
    /// teller ikke. Brukes til å se at en utregning ikke er foreldet mellom lesing og skriving.
    pub fn change_counter(&self) -> u64 {
        self.generation
    }

    /// Som `active_source_ids`, men på en indeksfil via egen skrivebeskyttet tilkobling (blokkerer ikke
    /// og blokkeres ikke av en åpen `Store`). Brukes av kilder som ikke eier indeksen.
    pub fn active_source_ids_at(path: &Path) -> Result<Vec<crate::model::SourceId>, StoreError> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        index::active_source_ids_on(&Connection::open_with_flags(path, flags)?)
    }

    /// Gjeldende `PRAGMA user_version`.
    pub fn user_version(&self) -> Result<u32, StoreError> {
        Ok(self
            .conn
            .pragma_query_value(None, "user_version", |r| r.get(0))?)
    }

    /// Sortert dump av alle skjemaobjekter (`type|name|sql`), uavhengig av opprettelsesrekkefølge.
    pub fn schema_dump(&self) -> Result<String, StoreError> {
        migrate::schema_dump(&self.conn)
    }
}
