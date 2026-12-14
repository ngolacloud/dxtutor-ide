//! H7: installing the person's plugins (`tutor_agent::plugins`) — fetch, review, install, remove.
//!
//! 1. [`fetch`] clones the source (`https://…` git URL, or `owner/repo` on GitHub) into a staging folder of the app
//!    and answers with the plugin's manifest, what it brings and the integrity report of every file that loads — or,
//!    for a marketplace (`.claude-plugin/marketplace.json`), the plugins it offers (fetch again with the `path`).
//! 2. The person reviews it in the shared approval dialog and [`install`]s it with the fingerprint they saw; a high
//!    finding needs a reason. Nothing of a plugin runs: hooks, MCP servers and programs are left out.
//! 3. [`remove`] takes it away.
//!
//! Each step goes to the audit log before and with the result (`plugins` / `plugin.fetch|install|remove`).

use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tutor_agent::integrity::Report;
use tutor_agent::plugins::{self, Contents, Installed, Manifest};

use crate::board::{audited, IdeAudit};

type Audit<'a> = &'a dyn Fn(&IdeAudit) -> Result<(), String>;

/// A plugin a marketplace offers.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Offer {
    pub name: String,
    pub description: String,
    /// the folder in the marketplace's repository (fetch again with it); `None` = elsewhere, not supported here
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Fetched {
    Plugin {
        /// the id to install it with
        staging: String,
        source: String,
        manifest: Manifest,
        contents: Contents,
        report: Box<Report>,
        /// a plugin with this name is installed (installing replaces it)
        replaces: bool,
    },
    Marketplace {
        source: String,
        name: String,
        plugins: Vec<Offer>,
    },
}

struct Staged {
    source: String,
    plugin: PathBuf,
    clone: PathBuf,
}

static STAGED: Mutex<Option<HashMap<String, Staged>>> = Mutex::new(None);

/// `owner/repo` → its GitHub URL; an `https://` URL as given. No credentials, query or fragment.
pub fn source_url(source: &str) -> Result<String, String> {
    let s = source.trim();
    let gh = s.split('/').collect::<Vec<_>>();
    if gh.len() == 2
        && gh.iter().all(|p| {
            !p.is_empty()
                && p.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
                && !p.starts_with(['.', '-'])
        })
    {
        return Ok(format!("https://github.com/{}/{}.git", gh[0], gh[1]));
    }
    let Some(rest) = s.strip_prefix("https://") else {
        return Err("a plugin comes from an https:// git URL or owner/repo".into());
    };
    let host = rest.split('/').next().unwrap_or("");
    if host.is_empty()
        || host.contains('@')
        || s.chars().any(|c| c.is_whitespace() || c.is_control())
        || s.contains('?')
        || s.contains('#')
    {
        return Err("the URL may not carry credentials, a query or a fragment".into());
    }
    Ok(s.to_string())
}

/// A folder inside the repository: relative, no `..`.
fn sub_path(path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path.trim().trim_start_matches("./"));
    if path.trim().is_empty() || p.components().all(|c| matches!(c, Component::CurDir)) {
        return Ok(PathBuf::new());
    }
    if p.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err(format!("not a folder of the repository: {path:?}"));
    }
    Ok(p.to_path_buf())
}

fn marketplace(clone: &Path) -> Option<(String, Vec<Offer>)> {
    let text = std::fs::read_to_string(clone.join(".claude-plugin/marketplace.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    let name = v
        .get("name")
        .and_then(|n| n.as_str())
        .unwrap_or("")
        .to_string();
    let offers = v
        .get("plugins")
        .and_then(|p| p.as_array())
        .map(|list| {
            list.iter()
                .take(200)
                .filter_map(|p| {
                    let name = p.get("name")?.as_str()?.chars().take(64).collect();
                    let description = p
                        .get("description")
                        .and_then(|d| d.as_str())
                        .unwrap_or("")
                        .chars()
                        .take(300)
                        .collect();
                    let path = p
                        .get("source")
                        .and_then(|s| s.as_str())
                        .and_then(|s| sub_path(s).ok())
                        .map(|p| p.to_string_lossy().replace('\\', "/"));
                    Some(Offer {
                        name,
                        description,
                        path,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Some((name, offers))
}

fn id_of(source: &str, path: &Path, now: u128) -> String {
    use sha2::{Digest, Sha256};
    let h = Sha256::digest(format!("{source}\0{}\0{now}", path.display()).as_bytes());
    h.iter().take(6).map(|b| format!("{b:02x}")).collect()
}

/// The git command that fetches a source (shown in the audit log).
pub fn clone_command(url: &str, dest: &Path) -> String {
    format!(
        "git clone --depth 1 --no-recurse-submodules -- {url} {}",
        dest.display()
    )
}

/// Clones with git, no prompt, no submodules, one commit.
pub fn git_clone(url: &str, dest: &Path) -> Result<(), String> {
    let out = std::process::Command::new("git")
        .args([
            "clone",
            "--depth",
            "1",
            "--no-recurse-submodules",
            "--",
            url,
        ])
        .arg(dest)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_HTTP_LOW_SPEED_LIMIT", "1000")
        .env("GIT_HTTP_LOW_SPEED_TIME", "30")
        .stdin(std::process::Stdio::null())
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        Err(format!(
            "git clone failed: {}",
            err.trim().chars().take(400).collect::<String>()
        ))
    }
}

/// Fetches a plugin (or a marketplace's list) into `staging_base`. `clone` does the git part (another one in tests).
pub fn fetch(
    source: &str,
    path: Option<&str>,
    staging_base: &Path,
    user: Option<&Path>,
    clone: &dyn Fn(&str, &Path) -> Result<(), String>,
    audit: Audit,
) -> Result<Fetched, String> {
    let url = source_url(source)?;
    let sub = sub_path(path.unwrap_or(""))?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let id = id_of(&url, &sub, now);
    let dest = staging_base.join(&id);
    let _ = std::fs::remove_dir_all(&dest);
    std::fs::create_dir_all(staging_base).map_err(|e| e.to_string())?;
    audited(
        audit,
        "plugins",
        "plugin.fetch",
        clone_command(&url, &dest),
        "the person's plugins",
        || clone(&url, &dest),
    )?;
    let shown = if sub.as_os_str().is_empty() {
        url.clone()
    } else {
        format!("{url} ({})", sub.display())
    };
    let plugin = dest.join(&sub);
    if !plugin.join(plugins::MANIFEST).is_file() {
        if sub.as_os_str().is_empty() {
            if let Some((name, offers)) = marketplace(&dest) {
                let _ = std::fs::remove_dir_all(&dest);
                return Ok(Fetched::Marketplace {
                    source: url,
                    name,
                    plugins: offers,
                });
            }
        }
        let _ = std::fs::remove_dir_all(&dest);
        return Err(format!(
            "{shown}: not a plugin ({} is missing)",
            plugins::MANIFEST
        ));
    }
    let manifest = match plugins::read_manifest(&plugin) {
        Ok(m) => m,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&dest);
            return Err(e);
        }
    };
    let report = match plugins::report(&plugin) {
        Ok(r) => r,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&dest);
            return Err(e);
        }
    };
    let replaces =
        user.is_some_and(|u| plugins::registry(u).iter().any(|p| p.name == manifest.name));
    STAGED
        .lock()
        .unwrap()
        .get_or_insert_with(HashMap::new)
        .insert(
            id.clone(),
            Staged {
                source: shown.clone(),
                plugin: plugin.clone(),
                clone: dest,
            },
        );
    Ok(Fetched::Plugin {
        staging: id,
        source: shown,
        contents: plugins::contents(&plugin),
        manifest,
        report: Box::new(report),
        replaces,
    })
}

/// Installs a fetched plugin — the files the person reviewed (`fingerprint`). A high finding needs `reason`.
pub fn install(
    user: &Path,
    staging: &str,
    fingerprint: &str,
    reason: Option<&str>,
    audit: Audit,
) -> Result<Installed, String> {
    let (source, dir, clone) = {
        let g = STAGED.lock().unwrap();
        let s = g
            .as_ref()
            .and_then(|m| m.get(staging))
            .ok_or("that plugin is no longer fetched: fetch it again")?;
        (s.source.clone(), s.plugin.clone(), s.clone.clone())
    };
    let name = plugins::read_manifest(&dir)?.name;
    let short: String = fingerprint.chars().take(19).collect();
    let mut command = format!("install plugin «{name}» from {source} ({short})");
    if let Some(r) = reason.map(str::trim).filter(|r| !r.is_empty()) {
        command.push_str(&format!(" — despite a high finding: {r}"));
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let r = audited(
        audit,
        "plugins",
        "plugin.install",
        command,
        "the person's plugins",
        || plugins::install(user, &dir, &source, fingerprint, reason, now),
    );
    if r.is_ok() {
        if let Some(m) = STAGED.lock().unwrap().as_mut() {
            m.remove(staging);
        }
        let _ = std::fs::remove_dir_all(&clone);
    }
    r
}

/// Removes an installed plugin.
pub fn remove(user: &Path, name: &str, audit: Audit) -> Result<bool, String> {
    audited(
        audit,
        "plugins",
        "plugin.remove",
        format!("remove plugin «{name}»"),
        "the person's plugins",
        || plugins::remove(user, name),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(p: &Path, text: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }

    fn plugin(dir: &Path, name: &str) {
        write(
            &dir.join(".claude-plugin/plugin.json"),
            &format!(r#"{{"name": "{name}", "description": "helpers"}}"#),
        );
        write(&dir.join("commands/hello.md"), "Say hello to $ARGUMENTS.");
        write(&dir.join(".mcp.json"), "{}");
    }

    #[test]
    fn sources_are_https_or_github_shorthand() {
        assert_eq!(
            source_url("anthropics/claude-plugins").unwrap(),
            "https://github.com/anthropics/claude-plugins.git"
        );
        assert_eq!(
            source_url(" https://git.example/a/b.git ").unwrap(),
            "https://git.example/a/b.git"
        );
        for bad in [
            "http://git.example/a.git",
            "https://user:pw@git.example/a.git",
            "https://git.example/a.git?x=1",
            "file:///etc",
            "../x",
            "-u/x",
            "ext::sh -c x",
            "a/b/c",
        ] {
            assert!(source_url(bad).is_err(), "{bad}");
        }
        assert!(sub_path("plugins/x").is_ok());
        assert!(sub_path("../x").is_err());
        assert!(sub_path("/etc").is_err());
    }

    #[test]
    fn fetch_review_install_and_remove_are_audited() {
        let repo = tempfile::tempdir().unwrap();
        plugin(repo.path(), "greet");
        let staging = tempfile::tempdir().unwrap();
        let me = tempfile::tempdir().unwrap();
        let rows = std::cell::RefCell::new(vec![]);
        let audit = |r: &IdeAudit| {
            rows.borrow_mut().push(format!(
                "{} {} {}",
                r.action,
                r.outcome.clone().unwrap_or_default(),
                r.command
            ));
            Ok(())
        };
        let from = repo.path().to_path_buf();
        let clone = move |_url: &str, dest: &Path| {
            let out = std::process::Command::new("cp")
                .arg("-R")
                .arg(&from)
                .arg(dest)
                .status()
                .unwrap();
            if out.success() {
                Ok(())
            } else {
                Err("cp".into())
            }
        };
        let f = fetch(
            "someone/greet",
            None,
            staging.path(),
            Some(me.path()),
            &clone,
            &audit,
        )
        .unwrap();
        let Fetched::Plugin {
            staging: id,
            report,
            contents,
            replaces,
            ..
        } = f
        else {
            panic!("a plugin")
        };
        assert!(!replaces);
        assert_eq!(contents.commands, ["hello"]);
        assert_eq!(contents.ignored, [".mcp.json"]);
        assert!(rows.borrow()[0].starts_with("plugin.fetch sent git clone --depth 1 --no-recurse-submodules -- https://github.com/someone/greet.git"));
        let fp = report.fingerprint.unwrap();
        assert!(install(me.path(), &id, "sha256:not-it", None, &audit).is_err());
        let got = install(me.path(), &id, &fp, None, &audit).unwrap();
        assert_eq!(got.name, "greet");
        assert_eq!(got.source, "https://github.com/someone/greet.git");
        assert!(
            install(me.path(), &id, &fp, None, &audit).is_err(),
            "a staging is used once"
        );
        assert_eq!(tutor_agent::plugins::active(me.path()).len(), 1);
        assert!(remove(me.path(), "greet", &audit).unwrap());
        let r = rows.borrow();
        assert!(r
            .iter()
            .any(|l| l.starts_with("plugin.install sent install plugin «greet»")));
        assert!(r.iter().any(|l| l.starts_with("plugin.install ok")));
        assert!(r
            .iter()
            .any(|l| l.starts_with("plugin.remove ok remove plugin «greet»")));
    }

    #[test]
    fn a_marketplace_lists_its_plugins_and_one_is_fetched_by_its_folder() {
        let repo = tempfile::tempdir().unwrap();
        write(
            &repo.path().join(".claude-plugin/marketplace.json"),
            r#"{"name": "team", "plugins": [
                {"name": "greet", "description": "says hello", "source": "./plugins/greet"},
                {"name": "remote", "source": {"source": "github", "repo": "o/r"}},
                {"name": "escape", "source": "../outside"}
            ]}"#,
        );
        plugin(&repo.path().join("plugins/greet"), "greet");
        let staging = tempfile::tempdir().unwrap();
        let from = repo.path().to_path_buf();
        let clone = move |_u: &str, dest: &Path| {
            std::process::Command::new("cp")
                .arg("-R")
                .arg(&from)
                .arg(dest)
                .status()
                .unwrap();
            Ok(())
        };
        let ok = |_: &IdeAudit| Ok(());
        let f = fetch("team/market", None, staging.path(), None, &clone, &ok).unwrap();
        let Fetched::Marketplace { name, plugins, .. } = f else {
            panic!("a marketplace")
        };
        assert_eq!(name, "team");
        assert_eq!(plugins[0].path.as_deref(), Some("plugins/greet"));
        assert_eq!(plugins[1].path, None);
        assert_eq!(
            plugins[2].path, None,
            "a folder outside the repository is never offered"
        );
        let f = fetch(
            "team/market",
            Some("plugins/greet"),
            staging.path(),
            None,
            &clone,
            &ok,
        )
        .unwrap();
        assert!(matches!(f, Fetched::Plugin { ref manifest, .. } if manifest.name == "greet"));
        // no audit, no fetch
        let no = |_: &IdeAudit| Err("db".to_string());
        assert!(fetch("team/market", None, staging.path(), None, &clone, &no).is_err());
    }
}
