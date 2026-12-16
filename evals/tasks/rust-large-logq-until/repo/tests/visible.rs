use logq::query_text;

const LOG: &str = "\
2026-03-03T08:00:00Z INFO api start version=4.2
2026-03-03T23:59:59Z WARN api slow request took=950ms path=/orders
2026-03-04T00:00:00Z INFO worker-1 job started job=17
2026-03-04T12:30:00Z ERROR api failed status=500 path=/checkout
# a comment
not an entry
2026-03-04T23:59:59Z INFO worker-2 job done job=17 took=120ms
2026-03-05T00:00:00Z INFO api start version=4.3
2026-03-05T09:10:00Z FATAL db disk full
";

fn lines(args: &[&str]) -> Vec<usize> {
    query_text(LOG, args)
        .unwrap()
        .entries
        .iter()
        .map(|e| e.line)
        .collect()
}

#[test]
fn everything() {
    let out = query_text(LOG, &[]).unwrap();
    assert_eq!(out.total, 7);
    assert_eq!(out.skipped, 1);
}

#[test]
fn since_a_day() {
    assert_eq!(lines(&["--since", "2026-03-05"]), vec![8, 9]);
}

#[test]
fn until_an_instant_is_inclusive() {
    assert_eq!(lines(&["--until", "2026-03-04T00:00:00Z"]), vec![1, 2, 3]);
}

#[test]
fn levels_services_fields() {
    assert_eq!(lines(&["--level", "error+"]), vec![4, 9]);
    assert_eq!(lines(&["--service", "worker-?"]), vec![3, 7]);
    assert_eq!(lines(&["--field", "took", ">", "100"]), vec![2, 7]);
    assert_eq!(lines(&["--grep", "job"]), vec![3, 7]);
}

#[test]
fn last_and_order() {
    assert_eq!(lines(&["--last", "10h"]), vec![7, 8, 9]);
    assert_eq!(lines(&["--reverse", "--limit", "2"]), vec![9, 8]);
}

#[test]
fn count_by_level() {
    let out = query_text(LOG, &["--count-by", "level"]).unwrap();
    assert_eq!(out.counts.get("INFO"), Some(&4));
}
