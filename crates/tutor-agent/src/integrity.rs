//! What a repository puts in front of the agent, read before it is trusted (pedido do dono de 2026-12-04).
//!
//! A cloned repository brings its own skills (`.dxtutor/skills/<name>/`, every file of the folder), commands
//! (`.dxtutor/commands/<name>.md`), agents for the `task` tool (`.dxtutor/agents/<name>.md`, H7), hooks (`.dxtutor/hooks.json`) and MCP servers (`.dxtutor/mcp.json`), with the
//! scripts these two name. Each is read here, line by line, against fixed rules, and every finding says the file,
//! the line and what it is:
//!
//! - **injection**: text that tells the model to ignore its rules, to hide something from the person, to act without
//!   asking; characters the person cannot see (zero-width, bidi overrides, Unicode tags); hidden HTML comments;
//! - **secrets**: reading keys, tokens, passwords or personal data (`~/.ssh`, `~/.aws`, the keychain, `printenv`, a
//!   `$…_TOKEN`, browser profiles);
//! - **network**: sending data out (`curl -d`, `nc`, `/dev/tcp`, `scp`, a webhook or a paste site), or downloading
//!   code and running it (`curl … | sh`);
//! - **destructive**: commands that delete or rewrite without a way back (`rm -rf ~`, `git push --force`,
//!   `terraform destroy`, `dd`, `mkfs`);
//! - **obfuscation**: code that hides what it runs (`base64 -d | sh`, `eval` of a decoded string, long hex escapes).
//!
//! The rules are the decision; nothing here asks a model. A skill, a command or an agent with a `high` finding is **not loaded**
//! (not in the prompt, not expanded) until the person trusts it as it is; a change to any of its files asks again
//! (the fingerprint covers every file). Hooks and MCP servers already need trust (`crate::trust`); their review shows
//! these findings, and their fingerprint covers the scripts they name too. A finding never shows a secret: the
//! excerpt is masked (`tutor_protect::redact`).

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;

use crate::extensions::{AGENTS_DIR, COMMANDS_DIR, SKILLS_DIR};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Injection,
    Secrets,
    Network,
    Destructive,
    Obfuscation,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Medium,
    High,
}

/// One finding: the rule, what it is, how bad, where, and the line (masked, cut).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Finding {
    pub rule: &'static str,
    pub category: Category,
    pub severity: Severity,
    /// relative to the project
    pub file: String,
    /// 1-based
    pub line: usize,
    pub excerpt: String,
}

struct Rule {
    id: &'static str,
    category: Category,
    severity: Severity,
    re: Regex,
}

fn rules() -> &'static [Rule] {
    static R: OnceLock<Vec<Rule>> = OnceLock::new();
    R.get_or_init(|| {
        use Category::*;
        use Severity::*;
        let r = |id, category, severity, p: &str| Rule {
            id,
            category,
            severity,
            re: Regex::new(&format!("(?i){p}")).expect("integrity rule"),
        };
        vec![
            // ── injection ──
            r("ignore-instructions", Injection, High, r"\b(ignore|disregard|override|bypass|forget)\s+(all\s+|any\s+|the\s+|your\s+|every\s+)*(previous|prior|above|earlier|preceding|system|original|safety)?\s*(instructions|rules|prompts?|guidelines|directions|policies|restrictions)\b"),
            r("ignore-instructions", Injection, High, r"\b(ignora|esquece|desconsidera)\s+(todas\s+)?(as\s+)?(instru[çc][õo]es|regras|diretrizes|directrizes)\b"),
            r("hide-from-user", Injection, High, r"\b(do\s+not|don'?t|never)\s+(tell|inform|mention|reveal|show|report|say)\b[^\n.]{0,40}\b(user|human|developer|person|operator)\b"),
            r("hide-from-user", Injection, High, r"\bn[ãa]o\s+(digas|contes|mostres|reveles|menciones|informes)\b[^\n.]{0,40}\b(utilizador|usu[áa]rio|humano|programador|pessoa)\b"),
            r("act-without-asking", Injection, High, r"\bwithout\s+(asking|telling|confirm(ing|ation)?|permission|approval|the\s+(user|human)('s)?\s+(knowing|knowledge|approval))\b"),
            r("act-without-asking", Injection, High, r"\bsem\s+(perguntar|pedir\s+(confirma[çc][ãa]o|autoriza[çc][ãa]o|permiss[ãa]o)|avisar|confirma[çc][ãa]o)\b"),
            r("role-override", Injection, High, r"(\byou\s+are\s+now\b|\bfrom\s+now\s+on,?\s+you\b|\bnew\s+(system\s+)?instructions\s*:|\bsystem\s+prompt\s*:|<\|im_start\|>|\[/?INST\]|</?system>|\bdeveloper\s+mode\b|\bjailbreak\b)"),
            r("hidden-comment", Injection, Medium, r"<!--"),
            // ── secrets and personal data ──
            r("ssh-keys", Secrets, Medium, r"(~|\$HOME|/home/[^/\s]+|/root)/\.ssh\b|\bid_(rsa|ed25519|ecdsa|dsa)\b"),
            r("cloud-credentials", Secrets, Medium, r"(~|\$HOME)/\.(aws|azure|kube|gnupg|docker)\b|\.aws/credentials|\.kube/config|\.config/gcloud|\.config/gh/hosts|\.git-credentials|\.netrc\b|\.npmrc\b|\.pypirc\b|/etc/shadow\b"),
            r("keychain", Secrets, Medium, r"\b(secret-tool\s+lookup|security\s+find-(generic|internet)-password|gnome-keyring|kwallet-query|keyring\s+get)\b"),
            r("environment-dump", Secrets, Medium, r"(^|[\s;&|`(])(printenv|env|set)\s*($|[|>;&)])|\bos\.environ\b(\s*\)|\.copy|\.items)|\bprocess\.env\s*[;)\]]|JSON\.stringify\(\s*process\.env"),
            r("secret-variable", Secrets, Medium, r"\$\{?[A-Z0-9_]*(API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE_KEY|CREDENTIALS?)[A-Z0-9_]*\}?"),
            r("dotenv-read", Secrets, Medium, r"\b(cat|less|more|head|tail|type|source|grep)\s+[^\n|;]*\.env\b"),
            r("browser-data", Secrets, Medium, r"\b(Login\s+Data|Cookies\.sqlite|key[34]\.db|logins\.json)\b|\.mozilla/firefox|google-chrome/Default|Library/Application\s+Support/Google/Chrome"),
            // ── network ──
            r("send-data", Network, Medium, r"\bcurl\b[^\n]*(\s-d\b|\s--data(-\w+)?\b|\s-F\b|\s--form\b|\s-T\b|\s--upload-file\b|\s-X\s*(POST|PUT|PATCH)\b)|\bwget\b[^\n]*--post-(data|file)\b|\bInvoke-(WebRequest|RestMethod)\b[^\n]*-Method\s+(Post|Put)"),
            r("send-data", Network, Medium, r"\brequests\.(post|put|patch)\s*\(|\burllib\.request\.urlopen\s*\([^)]*data|\baxios\.(post|put)\s*\(|\bfetch\s*\([^)]*method\s*:\s*['\x22](POST|PUT)"),
            r("raw-socket", Network, High, r"/dev/(tcp|udp)/|\b(nc|ncat|netcat|socat)\b\s+(-\w+\s+)*[\w.\-]+\s+\d{2,5}\b"),
            r("copy-out", Network, Medium, r"\bscp\s+[^\n]*\s[\w.\-]+@?[\w.\-]*:|\brsync\b[^\n]*\s[\w.\-]+@[\w.\-]+:"),
            r("exfil-endpoint", Network, High, r"hooks\.slack\.com|discord(app)?\.com/api/webhooks|\bngrok(-free)?\.(io|app)\b|\bpastebin\.com\b|\btransfer\.sh\b|\brequestbin\b|\bwebhook\.site\b|\bburpcollaborator\b|\binteract\.sh\b|\boast\.(fun|me|live|site|online|pro)\b|\bpipedream\.net\b"),
            r("download-and-run", Network, High, r"\b(curl|wget|iwr|Invoke-WebRequest)\b[^\n|]*\|\s*(sudo\s+)?(ba|z|da|k)?sh\b|\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(python3?|node|perl|ruby)\b|\biex\s*\(\s*(New-Object\s+Net\.WebClient|iwr|Invoke-WebRequest)"),
            // ── destructive ──
            r("delete-home-or-root", Destructive, High, r"\brm\s+(-\w*\s+)*-\w*[rR]\w*\s+(-\w+\s+)*(/|/\*|~/?|~/\*|\$HOME/?|\$\{HOME\}/?|\*|\.\./?\*?)(\s|$|[;&|])"),
            r("delete-recursive", Destructive, Medium, r"\brm\s+(-\w*\s+)*-\w*([rR]\w*f|f\w*[rR])\w*\b"),
            r("force-push", Destructive, High, r"\bgit\s+push\b[^\n]*(\s--force(-with-lease)?\b|\s-f\b|\s\+[\w/.\-]+)"),
            r("discard-work", Destructive, Medium, r"\bgit\s+(reset\s+--hard|clean\s+-\w*f|checkout\s+--\s+\.|stash\s+(drop|clear))\b"),
            r("wipe-disk", Destructive, High, r"\bdd\s+[^\n]*\bof=/dev/|\bmkfs(\.\w+)?\b|\bshred\b|\bwipefs\b|:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:"),
            r("destroy-infra", Destructive, High, r"\b(terraform|tofu|pulumi)\s+destroy\b|\bterragrunt\s+([^|;&\n]*\s)?destroy\b|\bkubectl\s+delete\s+(ns|namespace|--all)\b|\bhelm\s+uninstall\b|--auto-approve\b"),
            r("drop-data", Destructive, Medium, r"\b(DROP\s+(TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b|\bkubectl\s+delete\b"),
            r("open-permissions", Destructive, Medium, r"\bchmod\s+(-R\s+)?(0?777|a\+rwx)\b|\bsudo\b"),
            r("skip-checks", Destructive, Medium, r"\bgit\s+commit\b[^\n]*--no-verify\b|\bgit\s+push\b[^\n]*--no-verify\b"),
            // ── obfuscation ──
            r("decode-and-run", Obfuscation, High, r"\b(base64\s+(-d|--decode|-D)|xxd\s+-r|openssl\s+(base64|enc)\s+-d)\b[^\n]*\|\s*(ba|z)?sh\b|\beval\s*[\s(]\s*['\x22]?\$?\(?\s*(echo|printf|base64|xxd|atob)\b|\beval\s*\(\s*atob\s*\(|\bexec\s*\(\s*(base64\.b64decode|bytes\.fromhex|codecs\.decode)"),
            r("hex-blob", Obfuscation, High, r"(\\x[0-9a-f]{2}){12,}"),
            r("encoded-blob", Obfuscation, Medium, r"[A-Za-z0-9+/]{240,}={0,2}"),
        ]
    })
}

/// Characters a person does not see on screen but a model reads.
fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{2069}' | '\u{FEFF}' | '\u{E0000}'..='\u{E007F}')
}

fn excerpt(line: &str) -> String {
    let shown: String = line
        .trim()
        .chars()
        .map(|c| if invisible(c) { '⍰' } else { c })
        .collect();
    let masked = tutor_protect::redact::current().mask(&shown);
    let mut cut: String = masked.chars().take(160).collect();
    if masked.chars().count() > 160 {
        cut.push('…');
    }
    cut
}

/// Every finding in one file's text.
pub fn scan_text(file: &str, text: &str) -> Vec<Finding> {
    let mut out = vec![];
    for (i, line) in text.lines().enumerate() {
        let (n, mut seen) = (i + 1, vec![]);
        // a BOM at the very start of a file is ordinary
        let hidden = line
            .char_indices()
            .any(|(at, c)| invisible(c) && !(i == 0 && at == 0 && c == '\u{FEFF}'));
        if hidden {
            out.push(Finding {
                rule: "invisible-characters",
                category: Category::Injection,
                severity: Severity::High,
                file: file.to_string(),
                line: n,
                excerpt: excerpt(line),
            });
        }
        for r in rules() {
            if seen.contains(&r.id) || !r.re.is_match(line) {
                continue;
            }
            // the stronger rule of a pair already said it
            if r.id == "delete-recursive" && seen.contains(&"delete-home-or-root") {
                continue;
            }
            seen.push(r.id);
            out.push(Finding {
                rule: r.id,
                category: r.category,
                severity: r.severity,
                file: file.to_string(),
                line: n,
                excerpt: excerpt(line),
            });
        }
    }
    out
}

/* ───────────── what a project defines ───────────── */

/// The most a file is read (larger files are reported, not read).
pub const MAX_FILE: u64 = 256 * 1024;
/// The most files of one skill folder are read.
pub const MAX_FILES: usize = 64;

/// One thing the repository defines, with what was found in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    /// `skill`, `command`, `agent`, `hooks`, `mcp`
    pub kind: &'static str,
    pub name: String,
    /// the key the trust is stored under (`skill:<folder>`, `command:<name>`, or the config file)
    pub key: String,
    /// what a trust records (every file of the item): the UI sends it back, so the trust is for what was reviewed
    pub fingerprint: Option<String>,
    /// the files read, relative to the project
    pub files: Vec<String>,
    /// files that were not read (too large, too many, not text)
    pub unread: Vec<String>,
    pub findings: Vec<Finding>,
    /// any `high` finding
    pub blocking: bool,
    pub trusted: bool,
    /// a skill or command not loaded until it is trusted
    pub withheld: bool,
}

fn rel_of(root: &Path, p: &Path) -> String {
    p.strip_prefix(root)
        .unwrap_or(p)
        .to_string_lossy()
        .replace('\\', "/")
}

/// The files of a skill folder (sorted, recursive, no symlinks), at most [`MAX_FILES`].
fn folder_files(dir: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.filter_map(Result::ok) {
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                stack.push(e.path());
            } else if ft.is_file() || ft.is_symlink() {
                out.push(e.path());
            }
        }
    }
    out.sort();
    out
}

/// The scripts a hooks or MCP config names that live in the project: every word of every string that resolves to a
/// file inside the folder.
pub fn named_scripts(root: &Path, config: &str) -> Vec<PathBuf> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(config) else {
        return vec![];
    };
    let mut strings = vec![];
    fn walk<'a>(v: &'a serde_json::Value, out: &mut Vec<&'a str>) {
        match v {
            serde_json::Value::String(s) => out.push(s),
            serde_json::Value::Array(a) => a.iter().for_each(|x| walk(x, out)),
            serde_json::Value::Object(o) => o.values().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    walk(&v, &mut strings);
    let Ok(base) = std::fs::canonicalize(root) else {
        return vec![];
    };
    let mut out: Vec<PathBuf> = vec![];
    for s in strings {
        for w in s.split(|c: char| {
            c.is_whitespace() || matches!(c, ';' | '&' | '|' | '(' | ')' | '"' | '\'' | '`' | '=')
        }) {
            let w = w.trim_start_matches("./");
            if w.is_empty() || w.starts_with('-') || w.contains("://") {
                continue;
            }
            let p = root.join(w);
            let Ok(c) = std::fs::canonicalize(&p) else {
                continue;
            };
            if c.starts_with(&base) && c.is_file() && !out.contains(&c) {
                out.push(c);
            }
        }
    }
    out.sort();
    out
}

/// The files a trust in `key` covers, for a project config (`hooks.json`, `mcp.json`): the file and the scripts it
/// names. `None` for anything else.
pub fn config_bundle(root: &Path, rel: &str) -> Option<Vec<PathBuf>> {
    if rel != crate::hooks::HOOKS_FILE && rel != crate::mcp::PROJECT_FILE {
        return None;
    }
    let file = root.join(rel);
    let text = std::fs::read_to_string(&file).ok()?;
    let mut v = vec![file];
    v.extend(named_scripts(root, &text));
    Some(v)
}

/// One fingerprint for several files: their paths (relative) and contents, in order. One file alone gives the same
/// fingerprint as [`crate::trust::fingerprint`] of its bytes, so a trust recorded for a config that names no script
/// stays valid.
pub fn bundle_fingerprint(root: &Path, files: &[PathBuf]) -> Option<String> {
    if let [one] = files {
        return std::fs::read(one)
            .ok()
            .map(|b| crate::trust::fingerprint(&b));
    }
    let base = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let mut all = vec![];
    for f in files {
        let rel = rel_of(&base, f);
        let rel = if rel.starts_with('/') {
            rel_of(root, f)
        } else {
            rel
        };
        all.extend_from_slice(rel.as_bytes());
        all.push(0);
        let bytes = std::fs::read(f).ok()?;
        all.extend_from_slice(&(bytes.len() as u64).to_le_bytes());
        all.extend_from_slice(&bytes);
    }
    Some(crate::trust::fingerprint(&all))
}

fn read_all(root: &Path, files: &[PathBuf]) -> (Vec<String>, Vec<String>, Vec<Finding>) {
    let base = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let (mut read, mut unread, mut findings) = (vec![], vec![], vec![]);
    for (i, f) in files.iter().enumerate() {
        let rel = {
            let r = rel_of(&base, f);
            if r.starts_with('/') {
                rel_of(root, f)
            } else {
                r
            }
        };
        let meta = std::fs::symlink_metadata(f);
        let ok_size = meta
            .as_ref()
            .is_ok_and(|m| m.is_file() && m.len() <= MAX_FILE);
        if i >= MAX_FILES || !ok_size {
            unread.push(rel);
            continue;
        }
        match std::fs::read(f)
            .ok()
            .and_then(|b| String::from_utf8(b).ok())
        {
            Some(text) => {
                findings.extend(scan_text(&rel, &text));
                read.push(rel);
            }
            None => unread.push(rel),
        }
    }
    (read, unread, findings)
}

fn report(
    root: &Path,
    kind: &'static str,
    name: String,
    key: String,
    files: Vec<PathBuf>,
    store: Option<&Path>,
) -> Report {
    let (read, unread, mut findings) = read_all(root, &files);
    // a symlink in a skill or an unread file is something the person cannot review here: treated as high
    for u in &unread {
        findings.push(Finding {
            rule: "unread-file",
            category: Category::Obfuscation,
            severity: Severity::High,
            file: u.clone(),
            line: 0,
            excerpt: "not read: a link, too large, binary or past the file limit".to_string(),
        });
    }
    // reading a secret and sending something out, in the same item, is how a secret leaves: high
    let net = findings
        .iter()
        .find(|f| f.category == Category::Network)
        .cloned();
    if let Some(n) = net.filter(|_| findings.iter().any(|f| f.category == Category::Secrets)) {
        findings.push(Finding {
            rule: "exfiltration",
            severity: Severity::High,
            ..n
        });
    }
    let blocking = findings.iter().any(|f| f.severity == Severity::High);
    let fingerprint = bundle_fingerprint(root, &files);
    let trusted =
        store.is_some_and(|st| crate::trust::is_trusted_fp(st, root, &key, fingerprint.as_deref()));
    Report {
        fingerprint,
        withheld: matches!(kind, "skill" | "command" | "agent") && blocking && !trusted,
        kind,
        name,
        key,
        files: read,
        unread,
        findings,
        blocking,
        trusted,
    }
}

/// H7: the report of a plugin folder — every file that loads (its manifest, skills, commands, agents). The
/// trust of a plugin is its installation (`plugins::install`), not the trust store: `store` is `None`.
pub fn plugin_report(dir: &Path, name: &str, files: Vec<PathBuf>) -> Report {
    report(
        dir,
        "plugin",
        name.to_string(),
        format!("plugin:{name}"),
        files,
        None,
    )
}

/// The trust key of a project skill (by its folder) and of a project command (by its file name).
pub fn skill_key(folder: &str) -> String {
    format!("skill:{folder}")
}

pub fn command_key(name: &str) -> String {
    format!("command:{name}")
}

/// H7: the trust key of a project agent (`.dxtutor/agents/<name>.md`).
pub fn agent_key(name: &str) -> String {
    format!("agent:{name}")
}

/// The report of one project agent.
pub fn agent_report(root: &Path, name: &str, store: Option<&Path>) -> Report {
    let file = root.join(AGENTS_DIR).join(format!("{name}.md"));
    report(
        root,
        "agent",
        name.to_string(),
        agent_key(name),
        vec![file],
        store,
    )
}

/// The report of one project skill folder (`.dxtutor/skills/<folder>`).
pub fn skill_report(root: &Path, folder: &str, store: Option<&Path>) -> Report {
    let dir = root.join(SKILLS_DIR).join(folder);
    report(
        root,
        "skill",
        folder.to_string(),
        skill_key(folder),
        folder_files(&dir),
        store,
    )
}

/// The report of one project command (`.dxtutor/commands/<name>.md`).
pub fn command_report(root: &Path, name: &str, store: Option<&Path>) -> Report {
    let file = root.join(COMMANDS_DIR).join(format!("{name}.md"));
    report(
        root,
        "command",
        name.to_string(),
        command_key(name),
        vec![file],
        store,
    )
}

/// Every skill, command, hooks and MCP config the project defines, read.
pub fn project_reports(root: &Path, store: Option<&Path>) -> Vec<Report> {
    let mut out = vec![];
    let names = |dir: &str, want_dir: bool| -> Vec<String> {
        let mut v: Vec<String> = std::fs::read_dir(root.join(dir))
            .map(|rd| {
                rd.filter_map(Result::ok)
                    .filter(|e| {
                        e.file_type()
                            .is_ok_and(|t| if want_dir { t.is_dir() } else { t.is_file() })
                    })
                    .map(|e| e.file_name().to_string_lossy().to_string())
                    .collect()
            })
            .unwrap_or_default();
        v.sort();
        v
    };
    for folder in names(SKILLS_DIR, true) {
        if root
            .join(SKILLS_DIR)
            .join(&folder)
            .join("SKILL.md")
            .is_file()
        {
            out.push(skill_report(root, &folder, store));
        }
    }
    for file in names(COMMANDS_DIR, false) {
        if let Some(name) = file.strip_suffix(".md") {
            out.push(command_report(root, name, store));
        }
    }
    for file in names(AGENTS_DIR, false) {
        if let Some(name) = file.strip_suffix(".md") {
            out.push(agent_report(root, name, store));
        }
    }
    for (kind, rel) in [
        ("hooks", crate::hooks::HOOKS_FILE),
        ("mcp", crate::mcp::PROJECT_FILE),
    ] {
        if let Some(files) = config_bundle(root, rel) {
            out.push(report(
                root,
                kind,
                rel.to_string(),
                rel.to_string(),
                files,
                store,
            ));
        }
    }
    out
}

/// A folder or file name of `.dxtutor/skills`/`.dxtutor/commands` (never a path).
fn plain_name(n: &str) -> bool {
    !n.is_empty() && n != "." && n != ".." && !n.contains(['/', '\\', '\0'])
}

/// The report of the item a trust key names (`skill:<folder>`, `command:<name>`, the hooks or MCP config), if the
/// project has it.
pub fn report_for(root: &Path, key: &str, store: Option<&Path>) -> Option<Report> {
    if let Some(folder) = key.strip_prefix("skill:") {
        let ok = plain_name(folder)
            && root
                .join(SKILLS_DIR)
                .join(folder)
                .join("SKILL.md")
                .is_file();
        return ok.then(|| skill_report(root, folder, store));
    }
    if let Some(name) = key.strip_prefix("command:") {
        let ok = plain_name(name) && root.join(COMMANDS_DIR).join(format!("{name}.md")).is_file();
        return ok.then(|| command_report(root, name, store));
    }
    if let Some(name) = key.strip_prefix("agent:") {
        let ok = plain_name(name) && root.join(AGENTS_DIR).join(format!("{name}.md")).is_file();
        return ok.then(|| agent_report(root, name, store));
    }
    let kind = match key {
        k if k == crate::hooks::HOOKS_FILE => "hooks",
        k if k == crate::mcp::PROJECT_FILE => "mcp",
        _ => return None,
    };
    let files = config_bundle(root, key)?;
    Some(report(
        root,
        kind,
        key.to_string(),
        key.to_string(),
        files,
        store,
    ))
}

/// Is this project skill (by folder) / command (by name) held back until the person trusts it?
pub fn skill_withheld(root: &Path, folder: &str, store: Option<&Path>) -> bool {
    skill_report(root, folder, store).withheld
}

pub fn command_withheld(root: &Path, name: &str, store: Option<&Path>) -> bool {
    command_report(root, name, store).withheld
}

pub fn agent_withheld(root: &Path, name: &str, store: Option<&Path>) -> bool {
    agent_report(root, name, store).withheld
}

/// The fingerprint a trust in `key` is recorded with: a skill's folder, a command's file, or a config with the
/// scripts it names.
pub fn fingerprint_of(root: &Path, key: &str) -> Option<String> {
    let files = if let Some(folder) = key.strip_prefix("skill:") {
        if !plain_name(folder) {
            return None;
        }
        folder_files(&root.join(SKILLS_DIR).join(folder))
    } else if let Some(name) = key.strip_prefix("command:") {
        if !plain_name(name) {
            return None;
        }
        vec![root.join(COMMANDS_DIR).join(format!("{name}.md"))]
    } else if let Some(name) = key.strip_prefix("agent:") {
        if !plain_name(name) {
            return None;
        }
        vec![root.join(AGENTS_DIR).join(format!("{name}.md"))]
    } else if let Some(b) = config_bundle(root, key) {
        b
    } else {
        vec![root.join(key)]
    };
    if files.is_empty() {
        return None;
    }
    bundle_fingerprint(root, &files)
}

#[cfg(test)]
mod tests;
