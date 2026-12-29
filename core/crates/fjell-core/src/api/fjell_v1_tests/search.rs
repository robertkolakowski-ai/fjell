//! Konformitet for lokalt søk: scenariene i `conformance_search.json` kjøres mot ekte indeks (`Store`). Samme fil
//! kjøres mot `MockBridge` av `desktop/src/bridge/search.test.ts`; begge må gi samme treff i samme rekkefølge.
//! Kjernen er sannheten: avviker mocken, rettes mocken.

use super::conformance::{J, P};
use crate::model::{
    AssetMeta, Kind, ProtectFlags, SearchKind, SearchPage, SearchSort, SearchSpec, SourceId,
};
use crate::store::Store;

const FIXTURE: &str = include_str!("conformance_search.json");

fn spec_of(q: &J) -> SearchSpec {
    let opt = |k: &str| q.get(k);
    SearchSpec {
        text: opt("text").map(|v| v.s().to_string()).unwrap_or_default(),
        kind: opt("kind").map(|v| SearchKind::from_code(v.s()).expect("ukjent type")),
        from: opt("from").map(J::n),
        to: opt("to").map(J::n),
        camera: opt("camera").map(J::b),
        sort: opt("sort")
            .map(|v| SearchSort::from_code(v.s()).expect("ukjent rekkefølge"))
            .unwrap_or_default(),
        limit: opt("limit").map(|v| v.n() as u32).unwrap_or(0),
        offset: opt("offset").map(|v| v.n() as u32).unwrap_or(0),
    }
}

fn meta(path: &str, taken: i64, camera: Option<bool>, bytes: u64) -> AssetMeta {
    AssetMeta {
        source_id: SourceId(path.into()),
        kind: Kind::Photo,
        created_at: taken,
        mod_token: "m".into(),
        width: 4000,
        height: 3000,
        bytes,
        mime: "image/jpeg".into(),
        platform_screenshot_hint: false,
        has_camera_exif: camera,
        is_local: true,
        protect_flags: ProtectFlags::default(),
        albums: vec![],
        backup: None,
    }
}

fn library(fx: &J) -> Store {
    let mut s = Store::open_in_memory().unwrap();
    let assets = fx.field("assets").arr();
    let metas: Vec<_> = assets
        .iter()
        .map(|a| {
            let camera = match a.field("camera") {
                J::Null => None,
                v => Some(v.b()),
            };
            meta(
                a.field("path").s(),
                a.field("taken").n(),
                camera,
                a.field("bytes").n() as u64,
            )
        })
        .collect();
    s.upsert_assets(&metas).unwrap();
    let c = s.conn();
    let mut gid = 0;
    for (i, a) in assets.iter().enumerate() {
        let id = i as i64 + 1;
        for k in a.strs("kinds") {
            match k.as_str() {
                "duplicate" | "series" => {
                    gid += 1;
                    let kind = if k == "duplicate" { "exact" } else { "series" };
                    c.execute(
                        "INSERT INTO grp(id, kind, keeper_id, created_at) VALUES (?1, ?2, ?3, 0)",
                        rusqlite::params![gid, kind, id],
                    )
                    .unwrap();
                    c.execute(
                        "INSERT INTO grp_member(grp_id, asset_id, rank) VALUES (?1, ?2, 0)",
                        rusqlite::params![gid, id],
                    )
                    .unwrap();
                }
                other => {
                    c.execute(
                        "INSERT INTO suggestion(asset_id, kind, reason_code, confidence) VALUES (?1, ?2, 'r', 0.9)",
                        rusqlite::params![id, other],
                    )
                    .unwrap();
                }
            }
        }
    }
    s
}

#[test]
fn search_conformance_scenarios_hold_in_the_real_index() {
    let fx = P {
        s: FIXTURE.as_bytes(),
        i: 0,
    }
    .value();
    assert_eq!(fx.field("version").n(), 1);
    let s = library(&fx);
    for case in fx.field("cases").arr() {
        let name = case.field("name").s();
        let page: SearchPage = s.search(&spec_of(case.field("query"))).unwrap();
        let got: Vec<&str> = page.hits.iter().map(|h| h.name.as_str()).collect();
        let want = case.strs("names");
        assert_eq!(got, want, "{name}");
        assert_eq!(page.total as i64, case.field("total").n(), "{name}: total");
        assert!(!page.total_capped, "{name}");
    }
}
