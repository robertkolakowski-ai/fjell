//! Tester for skyanalysen (`smart`): forespørselens innhold, svarlesing, nøkkelhåndtering og hele jobben mot en
//! falsk leverandør. Ingen ekte nettkall.

use super::*;
use crate::dto_v1::SearchQueryDto;
use crate::production_source;
use fjell_fs::{FakeRecycleBin, FsSource};
use image::{DynamicImage, ImageFormat, RgbImage};
use std::io::Cursor;
use std::sync::atomic::AtomicUsize;
use std::time::Instant;

const KEY: &str = "sk-ant-api03-TESTNOKKEL-abcdefghijklmnop";

#[test]
fn request_has_only_picture_and_fixed_instruction() {
    let v = request_body(MODEL, "QUJD", "nb");
    assert_eq!(v["model"], "claude-haiku-5-5");
    let content = v["messages"][0]["content"].as_array().unwrap();
    assert_eq!(content.len(), 2);
    assert_eq!(content[0]["source"]["media_type"], "image/jpeg");
    assert_eq!(content[0]["source"]["data"], "QUJD");
    let all = v.to_string();
    // Ingen sti, filnavn eller metadata: bare modell, bilde og instruksjon.
    for forbidden in ["source_id", "path", "filename", "exif", "C:\\"] {
        assert!(!all.contains(forbidden), "{forbidden}");
    }
    assert!(instruction("nb").contains("Norwegian"));
    assert!(instruction("en").contains("English"));
}

#[test]
fn response_parsing_is_strict_and_clipped() {
    let ok = r#"{"content":[{"type":"thinking","thinking":""},{"type":"text","text":"```json\n{\"caption\":\" Hund på stranda \",\"keywords\":[\"hund\",\" strand \",\"\",\"sommer\"]}\n```"}],"stop_reason":"end_turn"}"#;
    let d = parse_response(200, ok).unwrap();
    assert_eq!(d.caption, "Hund på stranda");
    assert_eq!(d.keywords, "hund, strand, sommer");
    let many: Vec<String> = (0..30).map(|i| format!("\\\"k{i}\\\"")).collect();
    let big = format!(
        r#"{{"content":[{{"type":"text","text":"{{\"caption\":\"x\",\"keywords\":[{}]}}"}}]}}"#,
        many.join(",")
    );
    assert_eq!(
        parse_response(200, &big)
            .unwrap()
            .keywords
            .split(", ")
            .count(),
        MAX_KEYWORDS
    );
    // Avslag: behandlet, tomt.
    assert_eq!(
        parse_response(200, r#"{"content":[],"stop_reason":"refusal"}"#).unwrap(),
        Described::default()
    );
    for bad in [
        "",
        "ikke json",
        r#"{"content":[]}"#,
        r#"{"content":[{"type":"text","text":"hei"}]}"#,
        r#"{"content":[{"type":"text","text":"{\"caption\":1,\"keywords\":[]}"}]}"#,
    ] {
        assert_eq!(
            parse_response(200, bad),
            Err(DescribeError::BadAnswer),
            "{bad}"
        );
    }
    assert_eq!(parse_response(401, ""), Err(DescribeError::InvalidKey));
    assert_eq!(parse_response(429, ""), Err(DescribeError::RateLimited));
    assert_eq!(parse_response(529, ""), Err(DescribeError::Unavailable));
    assert_eq!(parse_response(400, ""), Err(DescribeError::Rejected));
}

#[test]
fn key_shape_and_debug_never_show_the_key() {
    assert!(valid_key(KEY));
    assert!(!valid_key("kort"));
    assert!(!valid_key("sk-ant-api03-har mellomrom-0000000000"));
    assert!(!valid_key(&format!("{KEY}\nX-Evil: 1")));
    let d = AnthropicDescriber::new(KEY.into(), MODEL);
    assert!(!format!("{d:?}").contains("TESTNOKKEL"));
}

// ---- Hele flyten mot en falsk leverandør ----

struct Fake {
    calls: AtomicUsize,
    fail_from: Option<usize>,
    seen: Mutex<Vec<String>>,
}

impl Describer for Fake {
    fn name(&self) -> &'static str {
        "fake"
    }
    fn describe(&self, jpeg_b64: &str, lang: &str) -> Result<Described, DescribeError> {
        let n = self.calls.fetch_add(1, Ordering::SeqCst);
        self.seen
            .lock()
            .unwrap()
            .push(format!("{lang}:{}", jpeg_b64.len()));
        if self.fail_from.is_some_and(|f| n >= f) {
            return Err(DescribeError::InvalidKey);
        }
        Ok(Described {
            caption: format!("Hund på stranda nummer {n}"),
            keywords: "hund, strand".into(),
        })
    }
}

fn fake(fail_from: Option<usize>) -> Arc<Fake> {
    Arc::new(Fake {
        calls: AtomicUsize::new(0),
        fail_from,
        seen: Mutex::new(vec![]),
    })
}

struct Env {
    root: PathBuf,
    sh: Shell,
}

impl Drop for Env {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn env(tag: &str, photos: u32) -> Env {
    let root = std::env::temp_dir().join(format!("fjell-smart-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let (lib, data) = (root.join("bibliotek"), root.join("appdata"));
    std::fs::create_dir_all(&lib).unwrap();
    std::fs::create_dir_all(&data).unwrap();
    for i in 0..photos {
        let img = RgbImage::from_fn(60, 40, |x, y| {
            image::Rgb([(x + i * 9) as u8, y as u8, (x ^ y) as u8])
        });
        let mut out = Cursor::new(Vec::new());
        DynamicImage::ImageRgb8(img)
            .write_to(&mut out, ImageFormat::Jpeg)
            .unwrap();
        std::fs::write(lib.join(format!("hemmelig-navn-{i}.jpg")), out.into_inner()).unwrap();
    }
    let bin = Arc::new(FakeRecycleBin {
        bin_dir: Some(root.join("papirkurv")),
        ..Default::default()
    });
    let sh = Shell::with_data_dir(&data, bin);
    let src = production_source(&data, &lib);
    let probe: fjell_fs::locality::LocalProbe = Arc::new(|_, _| true);
    sh.open_library_probe(
        &lib,
        Arc::new(src.with_locality(probe.clone())) as Arc<FsSource>,
        probe,
    )
    .unwrap();
    sh.start_scan(true).unwrap();
    let t = Instant::now();
    while sh.state().scan_phase != "done" {
        assert!(t.elapsed() < Duration::from_secs(30));
        std::thread::sleep(Duration::from_millis(10));
    }
    sh.smart.pause_ms.store(0, Ordering::Relaxed);
    Env { root, sh }
}

fn wait_idle(sh: &Shell) {
    let t = Instant::now();
    while sh.smart.running.load(Ordering::SeqCst) {
        assert!(
            t.elapsed() < Duration::from_secs(20),
            "jobben ble ikke ferdig"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn q(text: &str) -> SearchQueryDto {
    serde_json::from_value(serde_json::json!({ "text": text })).unwrap()
}

#[test]
fn off_by_default_and_enabling_needs_key_and_consent() {
    let e = env("gate", 1);
    let s = e.sh.smart_status().unwrap();
    assert!(!s.enabled && !s.has_key && !s.running);
    assert_eq!(e.sh.smart_start("nb").unwrap_err().detail, "disabled");
    assert_eq!(
        e.sh.smart_set_enabled(true, true).unwrap_err().detail,
        "key_required"
    );
    assert_eq!(
        e.sh.smart_set_key("for kort").unwrap_err().detail,
        "key_format"
    );
    e.sh.smart_set_key(KEY).unwrap();
    assert_eq!(
        e.sh.smart_set_enabled(true, false).unwrap_err().detail,
        "consent_required"
    );
    let s = e.sh.smart_set_enabled(true, true).unwrap();
    assert!(s.enabled && s.has_key);
    // Nøkkelen står aldri i statusen frontend får.
    assert!(!serde_json::to_string(&s).unwrap().contains("TESTNOKKEL"));
    // Fjerner du nøkkelen, er funksjonen av igjen.
    let s = e.sh.smart_clear_key().unwrap();
    assert!(!s.enabled && !s.has_key);
}

#[test]
fn job_describes_all_photos_then_search_finds_them_locally() {
    let e = env("job", 3);
    let f = fake(None);
    *e.sh.smart.test_describer.lock().unwrap() = Some(f.clone());
    e.sh.smart_set_key(KEY).unwrap();
    e.sh.smart_set_enabled(true, true).unwrap();
    assert_eq!(e.sh.smart_status().unwrap().eligible, 3);
    e.sh.smart_start("en").unwrap();
    wait_idle(&e.sh);
    let s = e.sh.smart_status().unwrap();
    assert_eq!(
        (s.described, s.sent_this_session, s.last_error),
        (3, 3, None)
    );
    assert_eq!(f.calls.load(Ordering::SeqCst), 3);
    // Språket følger med, og bare miniatyren (et par kB base64) sendes.
    assert!(f.seen.lock().unwrap().iter().all(|x| x.starts_with("en:")));
    let hits = e.sh.search(&q("strand")).unwrap();
    assert_eq!(hits.total, 3);
    assert_eq!(e.sh.search(&q("katt")).unwrap().total, 0);
    // Sletting av beskrivelsene: bildene er der, søket treffer ikke lenger.
    assert_eq!(e.sh.smart_delete_descriptions().unwrap(), 3);
    assert_eq!(e.sh.search(&q("strand")).unwrap().total, 0);
    assert_eq!(e.sh.search(&q("")).unwrap().total, 3);
}

#[test]
fn provider_error_stops_the_job_and_is_reported_by_code() {
    let e = env("err", 4);
    *e.sh.smart.test_describer.lock().unwrap() = Some(fake(Some(1)));
    e.sh.smart_set_key(KEY).unwrap();
    e.sh.smart_set_enabled(true, true).unwrap();
    e.sh.smart_start("nb").unwrap();
    wait_idle(&e.sh);
    let s = e.sh.smart_status().unwrap();
    assert_eq!(s.last_error, Some("invalid_key"));
    assert_eq!(s.described, 1);
}

#[test]
fn session_limit_stops_the_job() {
    let e = env("limit", 2);
    let f = fake(None);
    *e.sh.smart.test_describer.lock().unwrap() = Some(f.clone());
    e.sh.smart_set_key(KEY).unwrap();
    e.sh.smart_set_enabled(true, true).unwrap();
    e.sh.smart.sent.store(SESSION_LIMIT, Ordering::Relaxed);
    e.sh.smart_start("nb").unwrap();
    wait_idle(&e.sh);
    assert_eq!(f.calls.load(Ordering::SeqCst), 0);
    assert_eq!(
        e.sh.smart_status().unwrap().last_error,
        Some("session_limit")
    );
}

#[test]
fn cancel_and_disable_stop_before_the_next_image() {
    let e = env("cancel", 5);
    let f = fake(None);
    *e.sh.smart.test_describer.lock().unwrap() = Some(f.clone());
    e.sh.smart.pause_ms.store(400, Ordering::Relaxed);
    e.sh.smart_set_key(KEY).unwrap();
    e.sh.smart_set_enabled(true, true).unwrap();
    e.sh.smart_start("nb").unwrap();
    std::thread::sleep(Duration::from_millis(100));
    e.sh.smart_cancel().unwrap();
    wait_idle(&e.sh);
    assert!(f.calls.load(Ordering::SeqCst) < 5);
    // Slått av midt i en jobb gjør det samme.
    e.sh.smart_set_enabled(false, false).unwrap();
    assert_eq!(e.sh.smart_start("nb").unwrap_err().detail, "disabled");
}

#[test]
fn key_is_not_in_diagnostics_or_in_the_index() {
    let e = env("diag", 1);
    e.sh.smart_set_key(KEY).unwrap();
    let rapport = e.sh.diag_preview().unwrap();
    assert!(!serde_json::to_string(&rapport)
        .unwrap()
        .contains("TESTNOKKEL"));
    let dir = e.root.join("appdata");
    for entry in std::fs::read_dir(&dir).unwrap().flatten() {
        let p = entry.path();
        if p.is_file() && p.file_name().unwrap() != KEY_FILE {
            let bytes = std::fs::read(&p).unwrap();
            assert!(
                !bytes.windows(10).any(|w| w == b"TESTNOKKEL"),
                "nøkkelen står i {p:?}"
            );
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let m = std::fs::metadata(dir.join(KEY_FILE))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(m & 0o077, 0, "nøkkelfilen skal ikke være lesbar for andre");
    }
}
