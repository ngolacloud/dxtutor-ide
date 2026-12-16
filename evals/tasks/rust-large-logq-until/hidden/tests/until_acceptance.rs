use logq::query_text;

const DAYS: &str = "\
2026-03-03T23:59:59Z INFO api a
2026-03-04T00:00:00Z INFO api b
2026-03-04T09:30:00Z WARN api c
2026-03-04T23:59:59Z ERROR api d
2026-03-05T00:00:00Z INFO api e
2026-03-05T12:00:00+01:00 INFO api f
";

fn accept_msgs(args: &[&str]) -> Vec<String> {
    query_text(DAYS, args).unwrap().entries.iter().map(|e| e.message.clone()).collect()
}

#[test]
fn accept_until_a_day_includes_that_day() {
    assert_eq!(accept_msgs(&["--until", "2026-03-04"]), ["a", "b", "c", "d"]);
    assert_eq!(accept_msgs(&["--until=2026-03-03"]), ["a"]);
}

#[test]
fn accept_since_and_until_the_same_day_is_that_day() {
    assert_eq!(accept_msgs(&["--since", "2026-03-04", "--until", "2026-03-04"]), ["b", "c", "d"]);
    assert_eq!(accept_msgs(&["--since", "2026-03-05", "--until", "2026-03-05"]), ["e", "f"]);
}

#[test]
fn accept_instants_stay_exact() {
    assert_eq!(accept_msgs(&["--until", "2026-03-04T09:30:00Z"]), ["a", "b", "c"]);
    assert_eq!(accept_msgs(&["--until", "2026-03-04T09:29:59Z"]), ["a", "b"]);
    assert_eq!(accept_msgs(&["--since", "2026-03-04T23:59:59Z", "--until", "2026-03-05"]), ["d", "e", "f"]);
}

#[test]
fn accept_a_contradiction_is_still_refused() {
    assert!(query_text(DAYS, &["--since", "2026-03-05", "--until", "2026-03-04"]).is_err());
    assert!(query_text(DAYS, &["--since", "2026-03-05T00:00:01Z", "--until", "2026-03-05T00:00:00Z"]).is_err());
    assert!(query_text(DAYS, &["--since", "2026-03-04T12:00:00Z", "--until", "2026-03-04"]).is_ok());
}

#[test]
fn accept_the_count_follows_the_bounds() {
    let out = query_text(DAYS, &["--until", "2026-03-04", "--count-by", "level"]).unwrap();
    assert_eq!(out.matched, 4);
    assert_eq!(out.counts.get("ERROR"), Some(&1));
}
