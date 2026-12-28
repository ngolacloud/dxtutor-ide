//! What `dx-secret-check` says about the Secrets mounted in its Job (ADR-0015 O6; K03 of docs/v2/AUDIT-r23.md): each
//! one exists, each key has a value, and the host a value points to resolves from inside the cluster.
//!
//! **Never a value, nor a piece of one** — not in the report, not in an error, not in a DNS query: the host itself is
//! not said, and a value whose host cannot be read without doubt (a password with a `/` or an `@` not escaped) is
//! `not_checked` instead of being guessed.
//!
//! Signing in with the credentials is not done here: it needs each service's protocol and TLS.

use std::collections::BTreeMap;
use std::net::ToSocketAddrs;
use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use serde::Serialize;

/// The shape of the report: it changes when a reader has to change.
pub const PROTOCOL: u32 = 1;
/// Where the Job mounts each Secret: `<dir>/<secret>/<key>`.
pub const DEFAULT_DIR: &str = "/dxtutor/secrets";
/// How long a name may take to resolve.
const DNS_WAIT: Duration = Duration::from_secs(10);

/// One Secret to check: every key it has or, with `key`, that one (which must be there).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ask {
    pub secret: String,
    pub key: Option<String>,
}

fn name_ok(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 253
        && !s.starts_with("..")
        && s != "."
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

impl Ask {
    /// `SECRET` or `SECRET/KEY`, with the names Kubernetes takes (never a path out of the folder).
    pub fn parse(s: &str) -> Option<Ask> {
        let (secret, key) = match s.split_once('/') {
            Some((a, k)) => (a, Some(k)),
            None => (s, None),
        };
        (name_ok(secret) && !secret.starts_with('-') && key.is_none_or(name_ok)).then(|| Ask {
            secret: secret.into(),
            key: key.map(Into::into),
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Host {
    /// the value names no host
    None,
    Resolves,
    DoesNotResolve,
    /// it may name one, but it cannot be read without doubt
    NotChecked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyReport {
    pub key: String,
    pub exists: bool,
    pub readable: bool,
    /// more than blanks
    pub non_empty: bool,
    pub host: Host,
    pub ok: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretReport {
    pub secret: String,
    /// mounted, with at least one key (an optional Secret that is missing mounts as an empty folder)
    pub exists: bool,
    pub ok: bool,
    pub keys: Vec<KeyReport>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub protocol: u32,
    pub ok: bool,
    pub secrets: Vec<SecretReport>,
}

/// The hosts of a value: `Ok(vec![])` when it names none, `Err` when it may but cannot be read without doubt.
fn hosts(key: &str, value: &str) -> Result<Vec<String>, ()> {
    let v = value.trim();
    if v.contains(char::is_whitespace) {
        return Ok(vec![]); // a file (a certificate, a config), not an address
    }
    let url = v.strip_prefix("jdbc:").unwrap_or(v);
    let authority = match url.split_once("://") {
        Some((scheme, rest)) => {
            let known = !scheme.is_empty()
                && scheme.starts_with(|c: char| c.is_ascii_alphabetic())
                && scheme
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
            if !known {
                return Err(());
            }
            // the name of an SRV record, not of a host
            if scheme.ends_with("+srv") {
                return Err(());
            }
            let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
            let (auth, tail) = rest.split_at(end);
            if auth.is_empty() {
                return Ok(vec![]); // file:///…, a local socket
            }
            // `user:pa/ss@host`: what looks like the host is a piece of the credential
            if tail.contains('@') || auth.matches('@').count() > 1 {
                return Err(());
            }
            auth.rsplit('@').next().unwrap_or(auth)
        }
        None => {
            let k = key.to_ascii_uppercase().replace(['-', '.'], "_");
            let named = ["HOST", "HOSTNAME"]
                .iter()
                .any(|n| k == *n || k.ends_with(&format!("_{n}")));
            if !named || v.is_empty() {
                return Ok(vec![]);
            }
            v
        }
    };
    authority.split(',').map(host_of).collect()
}

/// `host`, `host:port` or `[ipv6]:port`.
fn host_of(s: &str) -> Result<String, ()> {
    let port_ok = |p: &str| p.parse::<u16>().is_ok();
    if let Some(rest) = s.strip_prefix('[') {
        let (ip, after) = rest.split_once(']').ok_or(())?;
        let ok = ip.parse::<std::net::Ipv6Addr>().is_ok()
            && (after.is_empty() || after.strip_prefix(':').is_some_and(port_ok));
        return ok.then(|| ip.to_string()).ok_or(());
    }
    let host = match s.split_once(':') {
        Some((h, p)) if port_ok(p) => h,
        Some(_) => return Err(()),
        None => s,
    };
    let ok = !host.is_empty()
        && host.len() <= 253
        && host.trim_end_matches('.').split('.').all(|l| {
            !l.is_empty()
                && l.len() <= 63
                && l.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        });
    ok.then(|| host.to_string()).ok_or(())
}

/// Does this machine resolve `host`? A server that does not answer counts as no.
pub fn resolves(host: &str) -> bool {
    let (tx, rx) = mpsc::channel();
    let host = host.to_string();
    std::thread::spawn(move || {
        let found = (host.as_str(), 0u16)
            .to_socket_addrs()
            .is_ok_and(|mut a| a.next().is_some());
        let _ = tx.send(found);
    });
    rx.recv_timeout(DNS_WAIT).unwrap_or(false)
}

fn check_key(dir: &Path, key: &str, resolve: &dyn Fn(&str) -> bool) -> KeyReport {
    let path = dir.join(key);
    let exists = path.is_file();
    let bytes = std::fs::read(&path).ok().filter(|_| exists);
    let non_empty = bytes
        .as_ref()
        .is_some_and(|b| b.iter().any(|c| !c.is_ascii_whitespace()));
    let host = match bytes.as_deref().map(std::str::from_utf8) {
        Some(Ok(text)) => match hosts(key, text) {
            Ok(h) if h.is_empty() => Host::None,
            Ok(h) if h.iter().all(|h| resolve(h)) => Host::Resolves,
            Ok(_) => Host::DoesNotResolve,
            Err(()) => Host::NotChecked,
        },
        _ => Host::None,
    };
    KeyReport {
        key: key.into(),
        exists,
        readable: bytes.is_some(),
        non_empty,
        host,
        ok: non_empty && host != Host::DoesNotResolve,
    }
}

/// Checks what was asked, one entry per Secret.
pub fn check(dir: &Path, asks: &[Ask], resolve: &dyn Fn(&str) -> bool) -> Report {
    // `true`: every key it has
    let mut wanted: BTreeMap<&str, (bool, Vec<&str>)> = BTreeMap::new();
    for a in asks {
        let w = wanted.entry(&a.secret).or_default();
        match &a.key {
            Some(k) => w.1.push(k),
            None => w.0 = true,
        }
    }
    let secrets: Vec<SecretReport> = wanted
        .into_iter()
        .map(|(secret, (all, asked))| {
            let at = dir.join(secret);
            // `..data` and `..2026_…` are the kubelet's own
            let present: Vec<String> = std::fs::read_dir(&at)
                .into_iter()
                .flatten()
                .flatten()
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|n| !n.starts_with(".."))
                .collect();
            let mut keys: Vec<String> = asked.into_iter().map(String::from).collect();
            if all {
                keys.extend(present.iter().cloned());
            }
            keys.sort();
            keys.dedup();
            let keys: Vec<KeyReport> = keys.iter().map(|k| check_key(&at, k, resolve)).collect();
            SecretReport {
                secret: secret.into(),
                exists: !present.is_empty(),
                ok: !present.is_empty() && keys.iter().all(|k| k.ok),
                keys,
            }
        })
        .collect();
    Report {
        protocol: PROTOCOL,
        ok: secrets.iter().all(|s| s.ok),
        secrets,
    }
}

#[cfg(test)]
mod tests;
