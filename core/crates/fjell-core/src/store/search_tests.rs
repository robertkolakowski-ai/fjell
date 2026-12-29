//! Tester for søk på metadata og ytelsesbudsjettet (< 10 ms på 50 000 rader, release).

use super::search::search_on;
use super::*;
use crate::model::{
    AssetId, AssetMeta, Kind, ProtectFlags, SearchKind, SearchPage, SearchSort, SearchSpec,
    SourceId, SEARCH_MAX_LIMIT,
};
use std::time::Instant;

fn meta(src: &str, created: i64, camera: Option<bool>) -> AssetMeta {
    AssetMeta {
        source_id: SourceId(src.into()),
        kind: Kind::Photo,
        created_at: created,
        mod_token: "m".into(),
        width: 4000,
        height: 3000,
        bytes: 1000,
        mime: "image/jpeg".into(),
        platform_screenshot_hint: false,
        has_camera_exif: camera,
        is_local: true,
        protect_flags: ProtectFlags::default(),
        albums: vec![],
        backup: None,
    }
}

fn spec(text: &str) -> SearchSpec {
    SearchSpec {
        text: text.into(),
        ..Default::default()
    }
}

fn sorted(text: &str, sort: SearchSort) -> SearchSpec {
    SearchSpec { sort, ..spec(text) }
}

fn names(p: &SearchPage) -> Vec<&str> {
    p.hits.iter().map(|h| h.name.as_str()).collect()
}

fn store() -> Store {
    let mut s = Store::open_in_memory().unwrap();
    // 2024-07-15, 2023-12-24, 2024-07-01 (UTC).
    s.upsert_assets(&[
        meta(
            "C:\\Bilder\\Ferie Hellas\\IMG_001.jpg",
            1_721_001_600,
            Some(true),
        ),
        meta("C:\\Bilder\\Jul\\Ørret.jpg", 1_703_376_000, Some(true)),
        meta(
            "C:\\Bilder\\Skjermbilder\\Screen 1.png",
            1_719_792_000,
            Some(false),
        ),
        meta("C:\\Bilder\\Ukjent\\x.jpg", 1_719_792_001, None),
    ])
    .unwrap();
    s
}

#[test]
fn text_matches_name_and_folder_case_insensitively_newest_first() {
    let s = store();
    assert_eq!(
        names(&s.search(&spec("")).unwrap()),
        ["IMG_001.jpg", "x.jpg", "Screen 1.png", "Ørret.jpg"]
    );
    assert_eq!(names(&s.search(&spec("hellas")).unwrap()), ["IMG_001.jpg"]);
    assert_eq!(
        names(&s.search(&spec("ferie IMG")).unwrap()),
        ["IMG_001.jpg"]
    );
    assert!(s.search(&spec("finnesikke")).unwrap().hits.is_empty());
    let h = &s.search(&spec("hellas")).unwrap().hits[0];
    assert_eq!(h.folder, "C:\\Bilder\\Ferie Hellas");
}

#[test]
fn asset_details_gives_name_folder_date_and_size_in_given_order() {
    let s = store();
    let all = s.search(&spec("")).unwrap().hits;
    let ids: Vec<_> = all.iter().map(|h| h.id).collect();
    // Omvendt rekkefølge og en ukjent id: svar følger forespørselen, ukjente hoppes over.
    let want = vec![ids[3], AssetId(9_999_999), ids[0]];
    let d = s.asset_details(&want).unwrap();
    assert_eq!(d.len(), 2);
    assert_eq!(
        (d[0].name.as_str(), d[0].folder.as_str()),
        ("Ørret.jpg", "C:\\Bilder\\Jul")
    );
    assert_eq!(d[0].taken_at, 1_703_376_000);
    assert_eq!(
        (d[1].name.as_str(), d[1].width, d[1].height, d[1].bytes),
        ("IMG_001.jpg", 4000, 3000, 1000)
    );
    assert!(s.asset_details(&[]).unwrap().is_empty());
}

#[test]
fn asset_details_reads_at_most_the_cap() {
    let s = store();
    let id = s.search(&spec("")).unwrap().hits[0].id;
    let many = vec![id; crate::model::ASSET_DETAILS_MAX + 25];
    assert_eq!(
        s.asset_details(&many).unwrap().len(),
        crate::model::ASSET_DETAILS_MAX
    );
}

#[test]
fn norwegian_letters_match_regardless_of_case() {
    let s = store();
    assert_eq!(names(&s.search(&spec("ørret")).unwrap()), ["Ørret.jpg"]);
    assert_eq!(names(&s.search(&spec("ØRRET")).unwrap()), ["Ørret.jpg"]);
    assert_eq!(s.search(&spec("ørret")).unwrap().total, 1);
}

#[test]
fn period_tokens_and_ranges() {
    let s = store();
    assert_eq!(s.search(&spec("2024")).unwrap().total, 3);
    assert_eq!(names(&s.search(&spec("2023-12")).unwrap()), ["Ørret.jpg"]);
    assert_eq!(
        names(&s.search(&spec("2024-07 ferie")).unwrap()),
        ["IMG_001.jpg"]
    );
    let r = SearchSpec {
        from: Some(1_719_792_000),
        to: Some(1_719_792_000),
        ..Default::default()
    };
    assert_eq!(names(&s.search(&r).unwrap()), ["Screen 1.png"]);
}

#[test]
fn camera_filter_excludes_unknown() {
    let s = store();
    let yes = SearchSpec {
        camera: Some(true),
        ..Default::default()
    };
    let no = SearchSpec {
        camera: Some(false),
        ..Default::default()
    };
    assert_eq!(s.search(&yes).unwrap().total, 2);
    assert_eq!(names(&s.search(&no).unwrap()), ["Screen 1.png"]);
}

#[test]
fn kind_filter_and_kinds_on_hits() {
    let s = store();
    let c = s.conn();
    c.execute_batch(
        "INSERT INTO grp(id, kind, keeper_id, created_at) VALUES (1,'exact',1,0),(2,'series',3,0);
         INSERT INTO grp_member(grp_id, asset_id, rank) VALUES (1,1,0),(1,2,1),(2,3,0);
         INSERT INTO suggestion(asset_id, kind, reason_code, confidence, status) VALUES
           (3,'screenshot','r',0.9,'pending'), (4,'blurry','r',0.9,'rejected'), (2,'blurry','r',0.9,'pending');",
    )
    .unwrap();
    let k = |k| SearchSpec {
        kind: Some(k),
        ..Default::default()
    };
    assert_eq!(
        names(&s.search(&k(SearchKind::Duplicate)).unwrap()),
        ["IMG_001.jpg", "Ørret.jpg"]
    );
    assert_eq!(
        names(&s.search(&k(SearchKind::Series)).unwrap()),
        ["Screen 1.png"]
    );
    assert_eq!(
        names(&s.search(&k(SearchKind::Screenshot)).unwrap()),
        ["Screen 1.png"]
    );
    assert_eq!(
        names(&s.search(&k(SearchKind::Blurry)).unwrap()),
        ["Ørret.jpg"],
        "avvist forslag teller ikke"
    );
    let p = s.search(&spec("screen")).unwrap();
    assert_eq!(
        p.hits[0].kinds,
        [SearchKind::Screenshot, SearchKind::Series]
    );
}

#[test]
fn paging_and_inactive_assets() {
    let mut s = Store::open_in_memory().unwrap();
    let ms: Vec<_> = (0..130)
        .map(|i| meta(&format!("d/{i:03}.jpg"), i, None))
        .collect();
    s.upsert_assets(&ms).unwrap();
    let p = s
        .search(&SearchSpec {
            limit: 50,
            offset: 100,
            ..Default::default()
        })
        .unwrap();
    assert_eq!((p.total, p.hits.len()), (130, 30));
    assert_eq!(p.hits[0].name, "029.jpg");
    s.conn()
        .execute("UPDATE asset SET state = 1 WHERE id = 1", [])
        .unwrap();
    assert_eq!(
        s.search(&spec("")).unwrap().total,
        129,
        "papirkurv søkes ikke"
    );
    let big = s
        .search(&SearchSpec {
            limit: 100_000,
            ..Default::default()
        })
        .unwrap();
    assert_eq!(big.hits.len(), 129.min(SEARCH_MAX_LIMIT as usize));
}

#[test]
fn like_wildcards_are_literal() {
    let mut s = Store::open_in_memory().unwrap();
    s.upsert_assets(&[meta("a/50%_off.jpg", 1, None), meta("a/other.jpg", 2, None)])
        .unwrap();
    assert_eq!(names(&s.search(&spec("%_")).unwrap()), ["50%_off.jpg"]);
}

/// Budsjett: < 10 ms (p95) på 50 000 rader i release; faktor 25 i debug. Filbasert som i appen.
#[test]
fn perf_50k_rows_within_budget() {
    let dir = std::env::temp_dir().join(format!("fjell-sok-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let mut s = Store::open(&dir.join("i.db")).unwrap();
    let ms: Vec<_> = (0..50_000)
        .map(|i| {
            meta(
                &format!("C:\\Bilder\\{}\\IMG_{i:06}.jpg", 2015 + i % 10),
                1_400_000_000 + (i as i64) * 3_000,
                Some(i % 7 != 0),
            )
        })
        .collect();
    s.upsert_assets(&ms).unwrap();
    // Hver tiende er beskrevet (realistisk: beskrivelsene kommer gradvis). `FJ_DESCRIBED_EVERY=1` måler verste tilfelle.
    let every: u32 = std::env::var("FJ_DESCRIBED_EVERY")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(10);
    s.conn()
        .execute_batch(&format!(
            "INSERT INTO grp(id, kind, keeper_id, created_at) VALUES (1,'visual',1,0);
             INSERT INTO grp_member(grp_id, asset_id, rank) SELECT 1, id, id FROM asset WHERE id % 5 = 0;
             INSERT INTO suggestion(asset_id, kind, reason_code, confidence) SELECT id, 'blurry', 'r', 0.9 FROM asset WHERE id % 11 = 0;
             INSERT INTO asset_caption(asset_id, caption, keywords, search_text, provider, created_at)
                 SELECT id, 'c', 'k', CASE WHEN id % 13 = 0 THEN 'hund på stranda strand sommer' ELSE 'skog og fjell tur' END, 'test', 0 FROM asset
                 WHERE id % {every} = 0;"
        ))
        .unwrap();
    let reader = s.reader().unwrap().unwrap();
    let specs = [
        spec(""),
        spec("img_04"),
        spec("2019 img_0123"),
        spec("2024-07"),
        SearchSpec {
            kind: Some(SearchKind::Duplicate),
            camera: Some(true),
            ..Default::default()
        },
        SearchSpec {
            kind: Some(SearchKind::Blurry),
            text: "2020".into(),
            ..Default::default()
        },
        spec("nomatch"),
        // Beskrivelser på alle radene (verste tilfelle for oppslaget per rad).
        spec("strand"),
        spec("hund sommer"),
        sorted("", SearchSort::Oldest),
        sorted("", SearchSort::Largest),
        sorted("img_04", SearchSort::Largest),
        sorted("2024-07", SearchSort::Largest),
        SearchSpec {
            kind: Some(SearchKind::Duplicate),
            ..sorted("", SearchSort::Largest)
        },
    ];
    let fac = if cfg!(debug_assertions) { 25.0 } else { 1.0 };
    let mut times = Vec::new();
    for _ in 0..5 {
        for sp in &specs {
            let t = Instant::now();
            let p = search_on(&reader, sp).unwrap();
            let ms = t.elapsed().as_secs_f64() * 1000.0;
            eprintln!("  {:?}: {ms:.2} ms", sp.text);
            times.push(ms);
            assert!(p.hits.len() <= 60);
        }
    }
    times.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let p95 = times[(times.len() as f64 * 0.95) as usize - 1];
    eprintln!("søk p95 = {p95:.2} ms (50 000 rader)");
    drop((reader, s));
    let _ = std::fs::remove_dir_all(&dir);
    assert!(p95 < 10.0 * fac, "søk p95 {p95:.2} ms");
}

/// Stor type (over `LARGE_KIND`) tas via indeksskanning i rekkefølge og skal gi samme svar som den lille veien.
#[test]
fn large_kind_uses_ordered_path_with_same_answers() {
    let mut s = Store::open_in_memory().unwrap();
    let ms: Vec<_> = (0..3_500)
        .map(|i| meta(&format!("s/{i:05}.jpg"), i as i64, None))
        .collect();
    s.upsert_assets(&ms).unwrap();
    s.conn()
        .execute_batch(
            "INSERT INTO grp(id, kind, keeper_id, created_at) VALUES (1,'series',1,0), (2,'exact',1,0);
             INSERT INTO grp_member(grp_id, asset_id, rank) SELECT 1, id, id FROM asset WHERE id % 7 <> 0;
             INSERT INTO grp_member(grp_id, asset_id, rank) SELECT 2, id, id FROM asset WHERE id % 2 = 0;",
        )
        .unwrap();
    let series = SearchSpec {
        kind: Some(SearchKind::Series),
        limit: 3,
        ..Default::default()
    };
    let p = s.search(&series).unwrap();
    assert_eq!(p.total, 3_500 - 500);
    assert_eq!(names(&p), ["03498.jpg", "03497.jpg", "03496.jpg"]);
    let dup = SearchSpec {
        kind: Some(SearchKind::Duplicate),
        limit: 2,
        offset: 1,
        ..Default::default()
    };
    let p = s.search(&dup).unwrap();
    assert_eq!(p.total, 1_750, "bilder i flere grupper telles én gang");
    assert_eq!(names(&p), ["03497.jpg", "03495.jpg"]);
    let period = SearchSpec {
        kind: Some(SearchKind::Series),
        from: Some(100),
        to: Some(109),
        ..Default::default()
    };
    assert_eq!(s.search(&period).unwrap().total, 9);
    // Samme vei for de andre rekkefølgene (alle er like store: da avgjør id-en).
    let by = |sort| {
        names(
            &s.search(&SearchSpec {
                sort,
                ..series.clone()
            })
            .unwrap(),
        )
        .join(" ")
    };
    assert_eq!(by(SearchSort::Oldest), "00000.jpg 00001.jpg 00002.jpg");
    assert_eq!(by(SearchSort::Largest), "03498.jpg 03497.jpg 03496.jpg");
}

/// Sidene henger sammen i alle rekkefølger, både via indeksen og via haugen (tekstsøk): ingen treff mangler eller gjentas.
#[test]
fn pages_are_consistent_in_every_order() {
    let mut s = Store::open_in_memory().unwrap();
    let ms: Vec<_> = (0..200u64)
        .map(|i| {
            let mut m = meta(&format!("s/{i:03}.jpg"), (i * 7 % 13) as i64, None);
            m.bytes = i * 11 % 17;
            m
        })
        .collect();
    s.upsert_assets(&ms).unwrap();
    for sort in SearchSort::ALL {
        for text in ["", "jpg"] {
            let page = |offset, limit| {
                s.search(&SearchSpec {
                    offset,
                    limit,
                    ..sorted(text, sort)
                })
                .unwrap()
                .hits
            };
            let all = page(0, 200);
            let key = |h: &crate::model::SearchHit| match sort {
                SearchSort::Newest => (-h.taken_at, -(h.id.0 as i64)),
                SearchSort::Oldest => (h.taken_at, h.id.0 as i64),
                SearchSort::Largest => (-(h.bytes as i64), -(h.id.0 as i64)),
            };
            assert_eq!(all.len(), 200);
            assert!(
                all.windows(2).all(|w| key(&w[0]) < key(&w[1])),
                "{sort:?} {text:?}"
            );
            let paged: Vec<_> = (0..200).step_by(30).flat_map(|o| page(o, 30)).collect();
            assert_eq!(paged, all, "{sort:?} {text:?}");
        }
    }
}

// ---- Beskrivelser til søk med vanlig språk (migrering 7, docs/v1/SMARTSOK.md) ----

fn id_of(s: &Store, name: &str) -> crate::model::AssetId {
    s.search(&spec(name)).unwrap().hits[0].id
}

#[test]
fn captions_are_pending_until_put_and_cleared_on_request() {
    let s = store();
    assert_eq!(s.smart_stats().unwrap().eligible, 4);
    assert_eq!(s.smart_stats().unwrap().described, 0);
    assert_eq!(s.smart_pending(10).unwrap().len(), 4);
    let id = id_of(&s, "IMG_001");
    assert!(s
        .smart_put(id, "Hund på stranda", "hund, strand, sommer", "test", 100)
        .unwrap());
    assert_eq!(s.smart_pending(10).unwrap().len(), 3);
    assert!(!s.smart_pending(10).unwrap().contains(&id));
    assert_eq!(s.smart_stats().unwrap().described, 1);
    // Tomt svar er «behandlet»: bildet står ikke i køen på nytt.
    let other = id_of(&s, "Screen");
    assert!(s.smart_put(other, "", "", "test", 101).unwrap());
    assert_eq!(s.smart_pending(10).unwrap().len(), 2);
    // Sletting: alt tilbake i køen, ingen bilder berørt.
    assert_eq!(s.smart_clear().unwrap(), 2);
    assert_eq!(s.smart_pending(10).unwrap().len(), 4);
    assert_eq!(s.search(&spec("")).unwrap().total, 4);
}

#[test]
fn search_finds_ascii_and_unicode_words_in_captions() {
    let s = store();
    let id = id_of(&s, "IMG_001");
    s.smart_put(id, "Hund på stranda", "hund, strand, sommer", "test", 100)
        .unwrap();
    assert_eq!(names(&s.search(&spec("strand")).unwrap()), ["IMG_001.jpg"]);
    assert_eq!(
        names(&s.search(&spec("HUND sommer")).unwrap()),
        ["IMG_001.jpg"]
    );
    // Ord med å: sammenlignes i Rust mot både sti og beskrivelse.
    assert_eq!(names(&s.search(&spec("på")).unwrap()), ["IMG_001.jpg"]);
    assert_eq!(names(&s.search(&spec("hund på")).unwrap()), ["IMG_001.jpg"]);
    assert!(s.search(&spec("katt")).unwrap().hits.is_empty());
    // Filnavn og beskrivelse kan blandes: ett ord treffer sti, ett treffer beskrivelse.
    assert_eq!(
        names(&s.search(&spec("hellas hund")).unwrap()),
        ["IMG_001.jpg"]
    );
    // Søkeord med LIKE-tegn tolkes bokstavelig også i beskrivelser.
    assert!(s.search(&spec("%")).unwrap().hits.is_empty());
}

#[test]
fn captions_are_clipped_and_ignore_inactive_assets() {
    let s = store();
    let id = id_of(&s, "IMG_001");
    let long = "a".repeat(5000);
    s.smart_put(id, &long, &long, "test", 1).unwrap();
    let n: i64 = s
        .conn()
        .query_row("SELECT length(search_text) FROM asset_caption", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(n <= 801, "{n}");
    assert!(!s
        .smart_put(crate::model::AssetId(9999), "x", "y", "test", 1)
        .unwrap());
}
