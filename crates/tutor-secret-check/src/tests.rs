use super::*;
use std::cell::RefCell;

const PW: &str = "hunter2-S3cr3t";

fn mount(dir: &Path, secret: &str, keys: &[(&str, &str)]) {
    // as the kubelet does it: the files behind `..data`
    let data = dir.join(secret).join("..2026_12_25");
    std::fs::create_dir_all(&data).unwrap();
    for (k, v) in keys {
        std::fs::write(data.join(k), v).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(format!("..2026_12_25/{k}"), dir.join(secret).join(k)).unwrap();
        #[cfg(not(unix))]
        std::fs::write(dir.join(secret).join(k), v).unwrap();
    }
}

fn asks(v: &[&str]) -> Vec<Ask> {
    v.iter().map(|s| Ask::parse(s).unwrap()).collect()
}

#[test]
fn a_name_never_leaves_the_folder() {
    assert_eq!(
        Ask::parse("web-env/DB_URL"),
        Some(Ask {
            secret: "web-env".into(),
            key: Some("DB_URL".into())
        })
    );
    for bad in [
        "", "/", "..", "a/", "a/../b", "../a", "a/..data", "--x", "a b", "a/b/c", ".",
    ] {
        assert_eq!(Ask::parse(bad), None, "{bad}");
    }
}

#[test]
fn what_exists_what_is_empty_and_what_resolves_and_never_a_value() {
    let d = tempfile::tempdir().unwrap();
    let url = format!("postgres://app:{PW}@db.shop.svc:5432/shop?sslmode=require");
    let gone = format!("redis://:{PW}@old-cache:6379/0");
    mount(
        d.path(),
        "web-env",
        &[("DB_URL", &url), ("API_KEY", PW), ("BLANK", " \n")],
    );
    mount(d.path(), "cache", &[("URL", &gone)]);
    std::fs::create_dir_all(d.path().join("optional")).unwrap();
    let asked = RefCell::new(vec![]);
    let resolve = |h: &str| {
        asked.borrow_mut().push(h.to_string());
        h == "db.shop.svc"
    };
    let r = check(
        d.path(),
        &asks(&[
            "web-env",
            "web-env/MISSING",
            "cache/URL",
            "optional",
            "absent",
        ]),
        &resolve,
    );
    let json = serde_json::to_string(&r).unwrap();
    for leak in [PW, "db.shop.svc", "old-cache", "postgres", "app"] {
        assert!(!json.contains(leak), "{leak} in {json}");
    }
    assert_eq!(*asked.borrow(), ["old-cache", "db.shop.svc"]);
    let s = |n: &str| r.secrets.iter().find(|s| s.secret == n).unwrap();
    let k = |n: &str| {
        let k = s("web-env").keys.iter().find(|k| k.key == n).unwrap();
        (k.exists, k.non_empty, k.host, k.ok)
    };
    assert_eq!(k("DB_URL"), (true, true, Host::Resolves, true));
    assert_eq!(k("API_KEY"), (true, true, Host::None, true));
    assert_eq!(k("BLANK"), (true, false, Host::None, false));
    assert_eq!(k("MISSING"), (false, false, Host::None, false));
    assert_eq!(
        s("web-env").keys.len(),
        4,
        "the kubelet's folders are not keys"
    );
    assert_eq!(s("cache").keys[0].host, Host::DoesNotResolve);
    for n in ["optional", "absent"] {
        assert!(!s(n).exists && !s(n).ok, "{n}");
    }
    assert!(!r.ok);
    assert!(check(d.path(), &asks(&["web-env/DB_URL"]), &resolve).ok);
}

#[test]
fn a_host_is_read_without_doubt_or_not_at_all() {
    let h = |k: &str, v: &str| hosts(k, v);
    let one = |x: &str| Ok(vec![x.to_string()]);
    assert_eq!(
        h("X", "https://api.example.com/v1\n"),
        one("api.example.com")
    );
    assert_eq!(h("X", "jdbc:postgresql://db:5432/x"), one("db"));
    assert_eq!(h("X", "amqp://u:p@[::1]:5672"), one("::1"));
    assert_eq!(h("DB_HOST", "db.internal:5432"), one("db.internal"));
    assert_eq!(
        h("X", "mongodb://u:p@a:1,b:2/x"),
        Ok(vec!["a".into(), "b".into()])
    );
    // no host at all
    for v in [
        "sqlite:///data/x.db",
        "plain-token",
        "",
        "-----BEGIN KEY-----\nhttps://x\n",
    ] {
        assert_eq!(h("X", v), Ok(vec![]), "{v}");
    }
    // a piece of the password would be asked to the DNS: not checked
    for v in [
        "postgres://u:pa/ss@db/x",
        "postgres://pa/ss@db/x",
        "postgres://u:pa#ss@db/x",
        "postgres://u:p@ss@db/x",
        "postgres://u:secret",
        "redis://:secret",
        "mongodb+srv://u:p@cluster.example.net/x",
    ] {
        assert_eq!(h("X", v), Err(()), "{v}");
    }
    assert_eq!(h("DB_HOST", "p@ss!"), Err(()));
}

#[test]
fn localhost_resolves_and_an_invalid_name_does_not() {
    assert!(resolves("localhost"));
    assert!(!resolves("nothing.invalid"));
}
