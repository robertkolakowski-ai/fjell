//! Lokalt søk på metadata (docs/v1/SOK.md). Del av `store` (L1). Bare lesing, én spørring per kall.
//!
//! Avhenger av: `model` og `super::Store`. Migrering 6 gir indeksen for standardvisningen. Søket treffer aktive bilder på filnavn og mappe (fra `asset.source_id`),
//! tatt-tidspunkt, kamera-EXIF (`has_camera_exif`) og type (duplikat- eller seriegruppe, forslagene uskarpt og
//! skjermbilde). Rekkefølge: nyest først, eller eldst eller størst når det er valgt (`SearchSort`). ASCII-ord søkes i SQL (`instr(lower(..))`); ord med andre tegn (æ, ø, å)
//! sammenlignes i Rust med Unicode-små bokstaver. Budsjett: < 10 ms på 50 000 rader (`just bench`).

use super::{Store, StoreError};
use crate::model::{
    AssetDetail, AssetId, SearchHit, SearchKind, SearchPage, SearchSort, SearchSpec,
    ASSET_DETAILS_MAX, SEARCH_MAX_LIMIT, SEARCH_TOTAL_CAP,
};
use rusqlite::{params_from_iter, types::Value, Connection};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const DEFAULT_LIMIT: u32 = 60;

const DUP: &str = "EXISTS (SELECT 1 FROM grp_member m JOIN grp g ON g.id = m.grp_id \
                   WHERE m.asset_id = a.id AND g.kind IN ('exact', 'visual'))";
const SER: &str = "EXISTS (SELECT 1 FROM grp_member m JOIN grp g ON g.id = m.grp_id \
                   WHERE m.asset_id = a.id AND g.kind = 'series')";
const BLUR: &str = "EXISTS (SELECT 1 FROM suggestion s WHERE s.asset_id = a.id AND s.kind = 'blurry' AND s.status <> 'rejected')";
const SHOT: &str = "EXISTS (SELECT 1 FROM suggestion s WHERE s.asset_id = a.id AND s.kind = 'screenshot' AND s.status <> 'rejected')";

/// Typer med flere enn dette antallet bilder regnes som store (se `search_on`).
const LARGE_KIND: usize = 3_000;
/// Samme grense for størst først. Her må hver rad slås opp utenfor indeksen, så typen må være større før det lønner seg.
const LARGE_KIND_BY_SIZE: usize = 12_000;

fn kind_exists_sql(k: SearchKind) -> &'static str {
    match k {
        SearchKind::Duplicate => DUP,
        SearchKind::Blurry => BLUR,
        SearchKind::Screenshot => SHOT,
        SearchKind::Series => SER,
    }
}

/// Kilde for typefilteret: ID-ene som har typen. Når en type er valgt drives spørringen fra denne (`CROSS JOIN` låser
/// rekkefølgen), så bare bilder med typen leses i stedet for hele biblioteket.
fn kind_source_sql(k: SearchKind) -> &'static str {
    match k {
        SearchKind::Duplicate => "SELECT m.asset_id AS id FROM grp_member m JOIN grp g ON g.id = m.grp_id WHERE g.kind IN ('exact', 'visual')",
        SearchKind::Blurry => "SELECT s.asset_id AS id FROM suggestion s WHERE s.kind = 'blurry' AND s.status <> 'rejected'",
        SearchKind::Screenshot => "SELECT s.asset_id AS id FROM suggestion s WHERE s.kind = 'screenshot' AND s.status <> 'rejected'",
        SearchKind::Series => "SELECT m.asset_id AS id FROM grp_member m JOIN grp g ON g.id = m.grp_id WHERE g.kind = 'series'",
    }
}

/// Dager siden 1970-01-01 for en sivilisert dato (proleptisk gregoriansk).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `2024` eller `2024-07` som (fra, til) i Unix-sekunder (UTC, til er inklusiv).
fn period_of(tok: &str) -> Option<(i64, i64)> {
    let b = tok.as_bytes();
    let digits = |s: &[u8]| !s.is_empty() && s.iter().all(u8::is_ascii_digit);
    let num = |s: &[u8]| std::str::from_utf8(s).ok()?.parse::<i64>().ok();
    match b.len() {
        4 if digits(b) => {
            let y = num(b)?;
            (1900..=2200).contains(&y).then(|| {
                (
                    days_from_civil(y, 1, 1) * 86_400,
                    days_from_civil(y + 1, 1, 1) * 86_400 - 1,
                )
            })
        }
        7 if digits(&b[..4]) && b[4] == b'-' && digits(&b[5..]) => {
            let (y, m) = (num(&b[..4])?, num(&b[5..])?);
            if !(1900..=2200).contains(&y) || !(1..=12).contains(&m) {
                return None;
            }
            let (ny, nm) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
            Some((
                days_from_civil(y, m, 1) * 86_400,
                days_from_civil(ny, nm, 1) * 86_400 - 1,
            ))
        }
        _ => None,
    }
}

fn split_path(src: &str) -> (&str, &str) {
    match src.rfind(['/', '\\']) {
        Some(i) => (&src[..i], &src[i + 1..]),
        None => ("", src),
    }
}

/// `%tok%` med `%`, `_` og `\` som vanlige tegn.
fn like_pattern(tok: &str) -> String {
    let mut p = String::with_capacity(tok.len() + 2);
    p.push('%');
    for c in tok.chars() {
        if matches!(c, '%' | '_' | '\\') {
            p.push('\\');
        }
        p.push(c);
    }
    p.push('%');
    p
}

struct Plan {
    /// `FROM`-ledd (alltid med `a` som `asset`).
    from: String,
    wher: String,
    args: Vec<Value>,
    /// Ord med ikke-ASCII-tegn: sammenlignes i Rust.
    unicode: Vec<String>,
    /// Minst ett tekstord (ikke periode) som må sjekkes mot stien.
    has_text: bool,
    /// Avgrenset på tatt-tidspunkt.
    has_period: bool,
}

fn plan(spec: &SearchSpec) -> Plan {
    let mut wher = String::from("a.state = 0");
    let mut args: Vec<Value> = Vec::new();
    let mut unicode = Vec::new();
    let mut has_text = false;
    let (mut from, mut to) = (spec.from, spec.to);
    for tok in spec.text.split_whitespace() {
        if let Some((f, t)) = period_of(tok) {
            from = Some(from.map_or(f, |x| x.max(f)));
            to = Some(to.map_or(t, |x| x.min(t)));
        } else if tok.is_ascii() {
            has_text = true;
            // `LIKE` er ASCII-ufølsom i SQLite og lager ingen kopi per rad (raskere enn `instr(lower(..))`).
            // Treff i sti/filnavn, eller i beskrivelsen (valgfri, `asset_caption`). Underspørringen er ukorrelert: den leses
            // én gang og gir en liten mengde id-er, i stedet for ett oppslag per bilde. `search_text` lagres med små
            // bokstaver (`smart_put`), så `instr` er nok og billigere enn `LIKE`.
            wher.push_str(
                " AND (a.source_id LIKE ? ESCAPE '\\' OR a.id IN \
                 (SELECT c.asset_id FROM asset_caption c WHERE instr(c.search_text, ?) > 0))",
            );
            args.push(Value::Text(like_pattern(tok)));
            args.push(Value::Text(tok.to_ascii_lowercase()));
        } else {
            has_text = true;
            unicode.push(tok.to_lowercase());
        }
    }
    let has_period = from.is_some() || to.is_some();
    if let Some(f) = from {
        wher.push_str(" AND a.created_at >= ?");
        args.push(Value::Integer(f));
    }
    if let Some(t) = to {
        wher.push_str(" AND a.created_at <= ?");
        args.push(Value::Integer(t));
    }
    if let Some(c) = spec.camera {
        wher.push_str(" AND a.has_camera_exif = ?");
        args.push(Value::Integer(c as i64));
    }
    let from = match spec.kind {
        Some(k) => format!(
            "({}) k CROSS JOIN asset a ON a.id = k.id",
            kind_source_sql(k)
        ),
        None => "asset a".to_string(),
    };
    Plan {
        from,
        wher,
        args,
        unicode,
        has_text,
        has_period,
    }
}

/// Kolonnen det sorteres på, og retningen. Id-en følger samme retning, så begge kan leses rett fra indeksen.
const fn sort_sql(s: SearchSort) -> (&'static str, &'static str) {
    match s {
        SearchSort::Newest => ("a.created_at", "DESC"),
        SearchSort::Oldest => ("a.created_at", "ASC"),
        SearchSort::Largest => ("a.bytes", "DESC"),
    }
}

/// Søker på en gitt tilkobling (f.eks. `Store::reader`).
pub fn search_on(conn: &Connection, spec: &SearchSpec) -> Result<SearchPage, StoreError> {
    let limit = if spec.limit == 0 {
        DEFAULT_LIMIT
    } else {
        spec.limit.min(SEARCH_MAX_LIMIT)
    } as usize;
    let offset = spec.offset as usize;
    let p = plan(spec);
    let cols = format!(
        "a.id, a.source_id, a.created_at, a.width, a.height, a.bytes, a.has_camera_exif, {DUP}, {BLUR}, {SHOT}, {SER}"
    );
    let map = |r: &rusqlite::Row<'_>| -> rusqlite::Result<SearchHit> {
        let src: String = r.get(1)?;
        let (folder, name) = split_path(&src);
        let mut kinds = Vec::new();
        for (i, k) in [
            SearchKind::Duplicate,
            SearchKind::Blurry,
            SearchKind::Screenshot,
            SearchKind::Series,
        ]
        .into_iter()
        .enumerate()
        {
            if r.get::<_, bool>(7 + i)? {
                kinds.push(k);
            }
        }
        Ok(SearchHit {
            id: AssetId(r.get::<_, i64>(0)? as u64),
            name: name.to_string(),
            folder: folder.to_string(),
            taken_at: r.get(2)?,
            width: r.get::<_, i64>(3)? as u32,
            height: r.get::<_, i64>(4)? as u32,
            bytes: r.get::<_, i64>(5)? as u64,
            camera: r.get::<_, Option<i64>>(6)?.map(|v| v != 0),
            kinds,
        })
    };
    let (col, dir) = sort_sql(spec.sort);
    let order = format!("ORDER BY {col} {dir}, a.id {dir}");
    // Størst først i en periode: størrelsesindeksen vet ikke noe om tid, så et kort tidsrom kunne lest hele biblioteket
    // rad for rad. Da er ett vanlig pass raskere.
    let index_order = !(spec.sort == SearchSort::Largest && p.has_period);

    // Indeksskanning i rekkefølge passer når filteret er svakt: ingen tekst/kamera, og enten ingen type eller en stor type
    // (da fylles taket raskt). Små typer drives fra typekilden i stedet (færre rader å lese).
    let large = match spec.sort {
        SearchSort::Largest => LARGE_KIND_BY_SIZE,
        SearchSort::Newest | SearchSort::Oldest => LARGE_KIND,
    };
    let ordered_kind = match spec.kind {
        None => Some(None),
        Some(k) => {
            let n: i64 = conn.query_row(
                &format!(
                    "SELECT COUNT(*) FROM (SELECT 1 FROM ({}) LIMIT {large})",
                    kind_source_sql(k)
                ),
                [],
                |r| r.get(0),
            )?;
            (n as usize >= large).then_some(Some(k))
        }
    };
    if let (true, Some(kind)) = (
        index_order && p.unicode.is_empty() && spec.camera.is_none() && !p.has_text,
        ordered_kind,
    ) {
        // Standardvisning og rene periodesøk: indeksskanning i rekkefølge (`idx_asset_state_created`, eller
        // `idx_asset_bytes` for størst først) som stopper etter taket, uten å lese hele biblioteket.
        let kind_filter = kind.map_or(String::new(), |k| format!(" AND {}", kind_exists_sql(k)));
        let index = match spec.sort {
            SearchSort::Largest => "idx_asset_bytes",
            SearchSort::Newest | SearchSort::Oldest => "idx_asset_state_created",
        };
        let sql = format!(
            "SELECT a.id FROM asset a INDEXED BY {index} WHERE {}{kind_filter} {order} LIMIT {}",
            p.wher,
            SEARCH_TOTAL_CAP + 1
        );
        let mut st = conn.prepare_cached(&sql)?;
        let ids: Vec<i64> = st
            .query_map(params_from_iter(p.args.iter()), |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        let n = ids.len() as u64;
        let mut hits = Vec::with_capacity(limit);
        let mut one = conn.prepare_cached(&format!("SELECT {cols} FROM asset a WHERE a.id = ?"))?;
        for id in ids.iter().skip(offset).take(limit) {
            hits.push(one.query_row([id], map)?);
        }
        return Ok(SearchPage {
            total: n.min(SEARCH_TOTAL_CAP),
            total_capped: n > SEARCH_TOTAL_CAP,
            hits,
        });
    }

    if p.unicode.is_empty() {
        // Ett pass uten sortering i SQL: radene strømmes, antallet telles og de `offset + limit` første
        // holdes i en liten haug (ingen indeks eller sorteringsbuffer for hele treffmengden).
        let keep = (offset + limit).min(SEARCH_TOTAL_CAP as usize);
        let sql = format!("SELECT a.id, {col} FROM {} WHERE {}", p.from, p.wher);
        let mut st = conn.prepare_cached(&sql)?;
        let mut rows = st.query(params_from_iter(p.args.iter()))?;
        // Haugen beholder de største nøklene. Eldst først snur begge tallene (`!` snur rekkefølgen uten overflyt).
        let flip = |(v, id): (i64, i64)| match spec.sort {
            SearchSort::Oldest => (!v, !id),
            SearchSort::Newest | SearchSort::Largest => (v, id),
        };
        let mut heap: BinaryHeap<Reverse<(i64, i64)>> = BinaryHeap::with_capacity(keep + 1);
        let mut n = 0u64;
        // Et bilde kan stå i flere grupper (eksakt og visuell): typekilden kan gi samme id flere ganger.
        let mut seen: std::collections::HashSet<i64> = std::collections::HashSet::new();
        while let Some(r) = rows.next()? {
            let id = r.get::<_, i64>(0)?;
            if spec.kind.is_some() && !seen.insert(id) {
                continue;
            }
            n += 1;
            let key = flip((r.get::<_, i64>(1)?, id));
            if heap.len() < keep {
                heap.push(Reverse(key));
            } else if let Some(Reverse(min)) = heap.peek() {
                if key > *min {
                    heap.pop();
                    heap.push(Reverse(key));
                }
            }
        }
        let mut ids: Vec<(i64, i64)> = heap.into_iter().map(|Reverse(k)| k).collect();
        ids.sort_unstable_by(|a, b| b.cmp(a));
        let mut hits = Vec::with_capacity(limit);
        let mut one = conn.prepare_cached(&format!("SELECT {cols} FROM asset a WHERE a.id = ?"))?;
        for (_, id) in ids.iter().skip(offset).take(limit).map(|k| flip(*k)) {
            hits.push(one.query_row([id], map)?);
        }
        return Ok(SearchPage {
            total: n.min(SEARCH_TOTAL_CAP),
            total_capped: n > SEARCH_TOTAL_CAP,
            hits,
        });
    }

    // Ord med æ/ø/å o.l.: SQL snevrer inn, Rust avgjør. Rader hentes uten typekolonner først.
    let sql = format!(
        "SELECT a.id, a.source_id, (SELECT c.search_text FROM asset_caption c WHERE c.asset_id = a.id) \
         FROM {} WHERE {} {order}",
        p.from, p.wher
    );
    let mut st = conn.prepare_cached(&sql)?;
    let ids: Vec<i64> = st
        .query_map(params_from_iter(p.args.iter()), |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })?
        .filter_map(|r| match r {
            Ok((id, src, caption)) => {
                let low = src.to_lowercase();
                let cap = caption.unwrap_or_default().to_lowercase();
                p.unicode
                    .iter()
                    .all(|t| low.contains(t.as_str()) || cap.contains(t.as_str()))
                    .then_some(Ok(id))
            }
            Err(e) => Some(Err(e)),
        })
        .collect::<Result<_, _>>()?;
    let mut ids = ids;
    if spec.kind.is_some() {
        let mut seen = std::collections::HashSet::new();
        ids.retain(|id| seen.insert(*id));
    }
    let total = ids.len() as u64;
    let mut hits = Vec::new();
    let mut one = conn.prepare_cached(&format!("SELECT {cols} FROM asset a WHERE a.id = ?"))?;
    for id in ids.iter().skip(offset).take(limit) {
        hits.push(one.query_row([id], map)?);
    }
    Ok(SearchPage {
        total: total.min(SEARCH_TOTAL_CAP),
        total_capped: total > SEARCH_TOTAL_CAP,
        hits,
    })
}

/// Detaljer for gitte bilder (Rydd fase C), i den rekkefølgen idene står. Ukjente id-er hoppes over; maks
/// `ASSET_DETAILS_MAX` id-er leses. Bare lesing.
pub fn asset_details_on(
    conn: &Connection,
    ids: &[AssetId],
) -> Result<Vec<AssetDetail>, StoreError> {
    let mut st = conn.prepare_cached(
        "SELECT a.source_id, a.created_at, a.width, a.height, a.bytes FROM asset a WHERE a.id = ?1",
    )?;
    let mut out = Vec::with_capacity(ids.len().min(ASSET_DETAILS_MAX));
    for id in ids.iter().take(ASSET_DETAILS_MAX) {
        let row = st.query_row([id.0 as i64], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
            ))
        });
        match row {
            Ok((src, taken_at, w, h, bytes)) => {
                let (folder, name) = split_path(&src);
                out.push(AssetDetail {
                    id: *id,
                    name: name.to_string(),
                    folder: folder.to_string(),
                    taken_at,
                    width: w as u32,
                    height: h as u32,
                    bytes: bytes as u64,
                });
            }
            Err(rusqlite::Error::QueryReturnedNoRows) => {}
            Err(e) => return Err(e.into()),
        }
    }
    Ok(out)
}

impl Store {
    /// Detaljer om bilder (se `asset_details_on`).
    pub fn asset_details(&self, ids: &[AssetId]) -> Result<Vec<AssetDetail>, StoreError> {
        asset_details_on(self.read_conn(), ids)
    }

    /// Søk på metadata i indeksen (se modulens dokumentasjon).
    pub fn search(&self, spec: &SearchSpec) -> Result<SearchPage, StoreError> {
        search_on(self.read_conn(), spec)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn periods() {
        assert_eq!(period_of("1970"), Some((0, 365 * 86_400 - 1)));
        assert_eq!(
            period_of("2024-02").map(|(f, t)| (t - f + 1) / 86_400),
            Some(29)
        );
        assert_eq!(period_of("2024-13"), None);
        assert_eq!(period_of("abcd"), None);
        assert_eq!(period_of("123"), None);
    }

    #[test]
    fn paths() {
        assert_eq!(
            split_path("C:\\Bilder\\Ferie\\a.jpg"),
            ("C:\\Bilder\\Ferie", "a.jpg")
        );
        assert_eq!(split_path("/r2/bilde.heic"), ("/r2", "bilde.heic"));
        assert_eq!(split_path("a.jpg"), ("", "a.jpg"));
    }
}
