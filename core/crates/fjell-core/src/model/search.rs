//! Lokalt søk på metadata (docs/v1/SOK.md). Rene typer; selve søket ligger i `store::search`.
//! Kjernen returnerer koder og tall, aldri tekst. Søket leser bare indeksen: ingenting sendes noe sted,
//! og ingenting endres.

use super::AssetId;

/// Høyeste antall treff per side.
pub const SEARCH_MAX_LIMIT: u32 = 200;
/// Antall treff det telles opp til. Over dette meldes «minst» (`SearchPage::total_capped`).
pub const SEARCH_TOTAL_CAP: u64 = 5_000;

/// Type bilde i søket. Samme begreper som i gjennomgangen.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum SearchKind {
    /// Medlem av en gruppe med duplikater (eksakte eller like).
    Duplicate,
    /// Har forslaget «uskarpt».
    Blurry,
    /// Har forslaget «skjermbilde».
    Screenshot,
    /// Medlem av en serie.
    Series,
}

impl SearchKind {
    pub const ALL: [SearchKind; 4] = [
        Self::Duplicate,
        Self::Blurry,
        Self::Screenshot,
        Self::Series,
    ];
    pub const fn code(self) -> &'static str {
        match self {
            Self::Duplicate => "duplicate",
            Self::Blurry => "blurry",
            Self::Screenshot => "screenshot",
            Self::Series => "series",
        }
    }
    pub fn from_code(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.code() == s)
    }
}

/// Rekkefølgen på treffene. Like verdier skilles på id, så sidene alltid henger sammen.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Default)]
pub enum SearchSort {
    /// Nyeste tatt-tidspunkt først.
    #[default]
    Newest,
    /// Eldste tatt-tidspunkt først.
    Oldest,
    /// Største fil først.
    Largest,
}

impl SearchSort {
    pub const ALL: [SearchSort; 3] = [Self::Newest, Self::Oldest, Self::Largest];
    pub const fn code(self) -> &'static str {
        match self {
            Self::Newest => "newest",
            Self::Oldest => "oldest",
            Self::Largest => "largest",
        }
    }
    pub fn from_code(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.code() == s)
    }
}

/// Søkespørring. Alle felt er valgfrie og kombineres med OG.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct SearchSpec {
    /// Ord adskilt med mellomrom; alle må finnes i filnavn eller mappe (store/små bokstaver likt).
    /// Et ord på formen `2024` eller `2024-07` leses som periode (UTC).
    pub text: String,
    pub kind: Option<SearchKind>,
    /// Tatt-tidspunkt fra og med (Unix-sekunder).
    pub from: Option<i64>,
    /// Tatt-tidspunkt til og med (Unix-sekunder).
    pub to: Option<i64>,
    /// `Some(true)`: har kamera-EXIF. `Some(false)`: har ikke. Ukjent (`NULL` i indeksen) treffer ingen av dem.
    pub camera: Option<bool>,
    pub sort: SearchSort,
    /// 0 gir standard (60); begrenses til `SEARCH_MAX_LIMIT`.
    pub limit: u32,
    pub offset: u32,
}

/// Ett treff. `name` og `folder` er fra kildens sti og vises bare lokalt.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SearchHit {
    pub id: AssetId,
    pub name: String,
    pub folder: String,
    pub taken_at: i64,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    pub camera: Option<bool>,
    pub kinds: Vec<SearchKind>,
}

/// Største antall bilder `asset_details` svarer for i ett kall.
pub const ASSET_DETAILS_MAX: usize = 50;

/// Detaljer om ett bilde til gruppevisningen (Rydd fase C). Samme felt som et søketreff, men uten typer:
/// `name` og `folder` er fra kildens sti og vises bare lokalt (aldri i logg eller diagnose).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AssetDetail {
    pub id: AssetId,
    pub name: String,
    pub folder: String,
    /// Unix-sekunder (tatt-tidspunkt, ellers filens dato).
    pub taken_at: i64,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct SearchPage {
    /// Antall treff (opptil `SEARCH_TOTAL_CAP`).
    pub total: u64,
    pub total_capped: bool,
    pub hits: Vec<SearchHit>,
}

/// Status for lokale beskrivelser (søk med vanlig språk, docs/v1/SMARTSOK.md).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SmartStats {
    /// Bilder som har en lagret beskrivelse.
    pub described: u64,
    /// Aktive bilder (kandidater for beskrivelse).
    pub eligible: u64,
}
