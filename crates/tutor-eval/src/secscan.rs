//! S4 (docs/v2/AUDIT-security.md): the security analysis of an integration candidate — static analysis
//! (SAST) of the lines the change ADDS, and the known vulnerabilities (SCA) of the packages it adds or
//! upgrades. What blocks the integration is decided by the gate (`tutor_board::project::integration`):
//! a `high` finding no accepted risk covers.
//!
//! - **Our own rules** ([`rules`]) always run: the usual sinks per language (SQL, shell, `eval`, TLS checks
//!   turned off, deserialization, HTML), line by line on the added lines only, tests skipped. They are kept
//!   narrow: a `high` one is a pattern that is exploitable as written; the rest are `medium`/`low`.
//! - **Tools, when installed**: ruff (`S` rules) for Python, gosec for Go, semgrep with the repository's OWN
//!   rules (`.semgrep.yml`, `.semgrep/`; the registry's need the network). One that is missing is said as
//!   `not_installed`, never as passed.
//! - **clippy** ([`clippy`], the integration review only): a closed list of lints on the Rust the change adds, compiled
//!   only inside the system's sandbox and without network (ADR-0013 S6.2b).
//! - **Dependencies**: for each lock file the change touches, the packages it adds or upgrades (compared with
//!   the base) are checked with the ecosystem's tool (`cargo audit`, `npm audit`, `pip-audit` for a pinned
//!   `requirements*.txt`), else osv-scanner (any lock it reads; a Go module by its `go.mod`), else trivy. No tool, or
//!   a tool that fails, is itself a `high` finding: an unchecked dependency never passes silently. A vulnerability
//!   whose severity the tool does not give (pip-audit never does) counts as `high` (ADR-0013 S6.2).
//!
//! Every finding has a stable key (the rule, the file and the TEXT of the line, not its number), so an
//! accepted risk survives lines moving above it, and a changed line is a new finding.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub mod clippy;

/// One security finding on the candidate.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SecFinding {
    /// stable: `sec:<source>:<rule>:<file>:<hash of the line>` (`sec:sca:<id>:<package>` for a vulnerability)
    pub key: String,
    /// `dxtutor` (our rules), `ruff`, `gosec`, `semgrep`, `clippy`, `cargo-audit`, `npm-audit`, `pip-audit`, `osv-scanner`, `trivy`
    pub source: String,
    pub rule: String,
    /// OWASP Top 10:2025, `A01`…`A10`
    pub category: String,
    /// `high` (blocks), `medium`, `low`
    pub severity: String,
    /// relative to the repository's top
    pub file: String,
    pub line: Option<usize>,
    pub message: String,
    #[serde(default)]
    pub fix: String,
}

/// What ran (or could not).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SecTool {
    pub name: String,
    /// `ran`, `not_installed`, `failed`, `skipped`
    pub status: String,
    /// required for this change (a dependency check): when it did not run, a `high` finding says so
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub detail: String,
}

/// The analysis of one candidate.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecReport {
    pub findings: Vec<SecFinding>,
    pub tools: Vec<SecTool>,
    /// files with added lines, and how many lines were read
    pub files: usize,
    pub lines: usize,
}

/// Runs a command that compiles the candidate — so runs its code — in the folder `dir`, inside the system's sandbox:
/// `(command, dir, scratch)`, `scratch` the only folder it may write. `Ok((succeeded, stdout, stderr))`.
pub type Compile<'a> = &'a dyn Fn(Command, &Path, &Path) -> Result<(bool, String, String), String>;

/// Where and with what the analysis runs.
pub struct Ctx<'a> {
    /// the repository's top, where `git` runs
    pub git_dir: &'a Path,
    /// the candidate's checkout (the files are read from there)
    pub tree: &'a Path,
    pub base: &'a str,
    pub commit: &'a str,
    /// builds a command for a tool (the desktop: in the login shell's environment)
    pub cmd: &'a dyn Fn(&str) -> Command,
    pub has: &'a dyn Fn(&str) -> bool,
    /// `Err`: why the candidate cannot be compiled here (no sandbox)
    pub compile: Result<Compile<'a>, String>,
}

/* ───── the added lines ───── */

/// The lines a `git diff -U0` adds, per file: `(line number in the new file, text)`.
pub fn added_lines(diff: &str) -> BTreeMap<String, Vec<(usize, String)>> {
    let mut out: BTreeMap<String, Vec<(usize, String)>> = BTreeMap::new();
    let mut file: Option<String> = None;
    let mut next = 0usize;
    for l in diff.lines() {
        if let Some(p) = l.strip_prefix("+++ ") {
            file = p.strip_prefix("b/").map(str::to_string);
            continue;
        }
        if l.starts_with("--- ") || l.starts_with("diff --git ") {
            continue;
        }
        if let Some(h) = l.strip_prefix("@@ ") {
            // @@ -a,b +c,d @@
            next = h
                .split_whitespace()
                .find_map(|t| t.strip_prefix('+'))
                .and_then(|t| t.split(',').next())
                .and_then(|n| n.parse().ok())
                .unwrap_or(0);
            continue;
        }
        if let (Some(f), Some(text)) = (&file, l.strip_prefix('+')) {
            out.entry(f.clone())
                .or_default()
                .push((next, text.to_string()));
            next += 1;
        }
    }
    out
}

/// Test code is not shipped: our rules leave it out (TLS checks off in a test, `eval` in a fixture…).
pub fn is_test_path(p: &str) -> bool {
    let lower = p.to_ascii_lowercase();
    let name = lower.rsplit('/').next().unwrap_or(&lower);
    lower.starts_with("tests/")
        || lower.starts_with("test/")
        || lower.contains("/tests/")
        || lower.contains("/test/")
        || lower.contains("__tests__/")
        || lower.contains("/fixtures/")
        || lower.starts_with("fixtures/")
        || lower.contains("/testdata/")
        || name.starts_with("test_")
        || name.ends_with("_test.go")
        || name.ends_with("_test.py")
        || name.ends_with("_tests.rs")
        || name.contains(".test.")
        || name.contains(".spec.")
}

fn line_hash(text: &str) -> String {
    let d = Sha256::digest(text.trim().as_bytes());
    d.iter().take(6).map(|b| format!("{b:02x}")).collect()
}

/// The stable key of a finding on a line.
pub fn finding_key(source: &str, rule: &str, file: &str, text: &str) -> String {
    format!("sec:{source}:{rule}:{file}:{}", line_hash(text))
}

/* ───── our rules ───── */

/// One of our rules.
pub struct Rule {
    pub id: &'static str,
    /// the file extensions it reads
    pub exts: &'static [&'static str],
    pub category: &'static str,
    pub severity: &'static str,
    pub message: &'static str,
    pub fix: &'static str,
    re: Regex,
    /// the line must also match this (case-insensitive), e.g. a token's name near `Math.random()`
    near: Option<Regex>,
    /// …and must not contain this
    unless: Option<&'static str>,
}

const PY: &[&str] = &["py"];
const JS: &[&str] = &[
    "js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts", "vue", "svelte",
];
const RS: &[&str] = &["rs"];
const GO: &[&str] = &["go"];
const JV: &[&str] = &["java", "kt", "kts", "scala"];
const PHP: &[&str] = &["php"];
const SECRETISH: &str = r"(?i)token|secret|passw|nonce|otp|session|salt|api_?key|reset|csrf";

#[allow(clippy::too_many_arguments)]
fn rule(
    id: &'static str,
    exts: &'static [&'static str],
    category: &'static str,
    severity: &'static str,
    re: &str,
    message: &'static str,
    fix: &'static str,
    near: Option<&str>,
    unless: Option<&'static str>,
) -> Rule {
    Rule {
        id,
        exts,
        category,
        severity,
        message,
        fix,
        re: Regex::new(re).expect("a valid rule"),
        near: near.map(|n| Regex::new(n).expect("a valid rule")),
        unless,
    }
}

/// Our rules, built once.
pub fn rules() -> &'static [Rule] {
    static R: OnceLock<Vec<Rule>> = OnceLock::new();
    R.get_or_init(|| {
        let shell = "a shell interprets this command: input in it becomes commands";
        let shell_fix = "run the program with its arguments as a list, without a shell";
        let sql = "SQL built from values: input in it becomes SQL";
        let sql_fix = "use the driver's parameters (placeholders) for every value";
        let tls = "the certificate check is turned off: anyone on the path can read and change the traffic";
        let tls_fix = "keep the verification on; trust a private CA explicitly if you need one";
        let eval = "code built from a value is run";
        let eval_fix = "parse the data (JSON, a lookup table) instead of running it";
        let html = "HTML built from a value: unescaped input becomes script";
        let html_fix = "set textContent, or escape for HTML (the framework's binding)";
        let rand = "a predictable random number for a secret value";
        let rand_fix = "use the system's CSPRNG (secrets, crypto.getRandomValues/randomUUID, crypto/rand)";
        vec![
            // Python
            rule("py-shell-true", PY, "A05", "high", r"subprocess\.\w+\(.*shell\s*=\s*True", shell, "pass a list and shell=False (the default)", None, None),
            rule("py-os-system", PY, "A05", "high", r#"\bos\.(?:system|popen)\(\s*(?:f["']|[^"'\s)])"#, shell, shell_fix, None, None),
            rule("py-eval", PY, "A05", "high", r#"(?:^|[^\w.])(?:eval|exec)\(\s*[^"'\s)]"#, eval, eval_fix, None, None),
            rule("py-sql", PY, "A05", "high", r#"\.execute(?:many)?\(\s*(?:f["']|["'][^"']*["']\s*(?:%|\.format\b|\+))"#, sql, "cursor.execute(sql, params) with %s/? placeholders", None, None),
            rule("py-tls", PY, "A04", "high", r"verify\s*=\s*False|ssl\._create_unverified_context|CERT_NONE", tls, tls_fix, None, None),
            rule("py-pickle", PY, "A08", "medium", r"\b(?:pickle|cPickle|dill|marshal)\.loads?\(", "unpickling runs code: never on data from outside", "use JSON with a schema", None, None),
            rule("py-yaml", PY, "A08", "medium", r"\byaml\.load\(", "yaml.load builds arbitrary objects", "yaml.safe_load", None, Some("SafeLoader")),
            rule("py-weak-hash", PY, "A04", "low", r"\bhashlib\.(?:md5|sha1)\(", "MD5/SHA-1 are broken for security uses", "SHA-256 for checksums; argon2id/bcrypt/scrypt for passwords", None, None),
            rule("py-random-secret", PY, "A04", "medium", r"\brandom\.(?:random|randint|randrange|choice|choices|getrandbits)\(", rand, rand_fix, Some(SECRETISH), None),
            rule("py-debug", PY, "A02", "medium", r"^\s*DEBUG\s*=\s*True\b", "debug mode shows internals and code to anyone", "read it from the environment, off by default", None, None),
            // JavaScript / TypeScript
            rule("js-eval", JS, "A05", "high", r#"(?:^|[^\w.$])eval\(\s*[^"'`\s)]"#, eval, eval_fix, None, None),
            rule("js-function", JS, "A05", "high", r"\bnew\s+Function\(", eval, eval_fix, None, None),
            rule("js-exec", JS, "A05", "high", r"\b(?:exec|execSync)\(\s*`[^`]*\$\{", shell, "execFile/spawn with an argument array", None, None),
            rule("js-sql", JS, "A05", "high", r"(?i)\.(?:query|execute|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)\(\s*`[^`]*\b(?:select|insert|update|delete)\b[^`]*\$\{", sql, sql_fix, None, None),
            rule("js-sql-concat", JS, "A05", "high", r#"(?i)\.(?:query|execute)\(\s*["'][^"']*\b(?:select|insert|update|delete)\b[^"']*["']\s*\+"#, sql, sql_fix, None, None),
            rule("js-tls", JS, "A04", "high", r#"rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0"#, tls, tls_fix, None, None),
            rule("js-html", JS, "A05", "medium", r#"\.(?:innerHTML|outerHTML)\s*\+?=\s*(?:[^"'`\s;]|`[^`]*\$\{)|dangerouslySetInnerHTML|\.insertAdjacentHTML\(|document\.write\(|v-html="#, html, html_fix, None, Some("esc(")),
            rule("js-random-secret", JS, "A04", "medium", r"Math\.random\(\)", rand, rand_fix, Some(SECRETISH), None),
            rule("js-cors-any", JS, "A02", "medium", r#"Access-Control-Allow-Origin["']?\s*[,:]\s*["']\*"#, "any site may read the answers with the user's credentials", "allow only the known origins", None, None),
            // Rust
            rule("rs-sql", RS, "A05", "high", r"(?:\.|::)(?:query|execute|prepare|query_row|query_map|query_as|query_scalar|batch_execute)\(\s*&?format!\(", sql, "bind every value (`?1`, `$1`) instead of format!", None, None),
            rule("rs-shell", RS, "A05", "medium", r#"Command::new\(\s*"(?:sh|bash|zsh|cmd|cmd\.exe|powershell|pwsh)""#, shell, shell_fix, None, None),
            rule("rs-tls", RS, "A04", "high", r"danger_accept_invalid_(?:certs|hostnames)\(\s*true", tls, tls_fix, None, None),
            // Go
            rule("go-sql", GO, "A05", "high", r#"\.(?:Query|QueryRow|QueryContext|QueryRowContext|Exec|ExecContext)\([^)]*(?:fmt\.Sprintf\(|"\s*\+)"#, sql, "db.Query(sql, args...) with ? or $1", None, None),
            rule("go-shell", GO, "A05", "medium", r#"exec\.Command(?:Context)?\([^)]*"(?:sh|bash)"\s*,\s*"-c""#, shell, shell_fix, None, None),
            rule("go-tls", GO, "A04", "high", r"InsecureSkipVerify\s*:\s*true", tls, tls_fix, None, None),
            // Java / Kotlin / Scala
            rule("jv-sql", JV, "A05", "high", r#"\.(?:executeQuery|executeUpdate|execute|prepareStatement|createQuery|createNativeQuery)\(\s*"[^"]*"\s*\+"#, sql, "PreparedStatement with ? and setX", None, None),
            rule("jv-exec", JV, "A05", "high", r"Runtime\.getRuntime\(\)\.exec\([^)]*\+", shell, "ProcessBuilder with an argument list", None, None),
            rule("jv-deser", JV, "A08", "medium", r"\bnew\s+ObjectInputStream\(", "Java deserialization of outside data runs code", "JSON with a schema, or an allow-list filter", None, None),
            rule("jv-tls", JV, "A04", "high", r"ALLOW_ALL_HOSTNAME_VERIFIER|NoopHostnameVerifier|TrustAllStrategy", tls, tls_fix, None, None),
            // PHP
            rule("php-sql", PHP, "A05", "high", r"(?:mysqli_query|->query|->exec)\([^)]*\$_(?:GET|POST|REQUEST|COOKIE)", sql, "PDO prepared statements", None, None),
            rule("php-exec", PHP, "A05", "high", r"\b(?:system|exec|shell_exec|passthru|popen|proc_open)\([^)]*\$_(?:GET|POST|REQUEST|COOKIE)", shell, "escapeshellarg, or no shell", None, None),
            rule("php-eval", PHP, "A05", "high", r"\beval\(\s*\$", eval, eval_fix, None, None),
        ]
    })
}

fn ext_of(path: &str) -> &str {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.rsplit_once('.').map(|(_, e)| e).unwrap_or("")
}

fn is_comment(text: &str) -> bool {
    let t = text.trim_start();
    t.starts_with("//")
        || t.starts_with('#')
        || t.starts_with("/*")
        || t.starts_with('*')
        || t.starts_with("--")
}

/// Our rules on the added lines of one file.
pub fn check_lines(file: &str, lines: &[(usize, String)]) -> Vec<SecFinding> {
    if is_test_path(file) {
        return vec![];
    }
    let ext = ext_of(file).to_ascii_lowercase();
    let mut out = vec![];
    for r in rules().iter().filter(|r| r.exts.contains(&ext.as_str())) {
        for (n, text) in lines {
            if is_comment(text) || text.len() > 2000 || !r.re.is_match(text) {
                continue;
            }
            if r.near.as_ref().is_some_and(|near| !near.is_match(text)) {
                continue;
            }
            if r.unless.is_some_and(|u| text.contains(u)) {
                continue;
            }
            out.push(SecFinding {
                key: finding_key("dxtutor", r.id, file, text),
                source: "dxtutor".into(),
                rule: r.id.into(),
                category: r.category.into(),
                severity: r.severity.into(),
                file: file.into(),
                line: Some(*n),
                message: r.message.into(),
                fix: r.fix.into(),
            });
        }
    }
    out
}

/* ───── the tools ───── */

fn output(mut c: Command, dir: &Path) -> Result<(i32, String, String), String> {
    let o = c
        .current_dir(dir)
        .stdin(Stdio::null())
        .env("NO_COLOR", "1")
        .output()
        .map_err(|e| e.to_string())?;
    Ok((
        o.status.code().unwrap_or(-1),
        String::from_utf8_lossy(&o.stdout).into_owned(),
        String::from_utf8_lossy(&o.stderr).into_owned(),
    ))
}

fn last_line(s: &str) -> String {
    s.lines()
        .rev()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("")
        .chars()
        .take(300)
        .collect()
}

fn rel_to(top: &Path, p: &str) -> String {
    let path = Path::new(p);
    path.strip_prefix(top)
        .map(|r| r.display().to_string())
        .unwrap_or_else(|_| p.trim_start_matches("./").to_string())
}

/// A finding a tool reported, kept only on an added line.
#[allow(clippy::too_many_arguments)]
fn on_added(
    added: &BTreeMap<String, Vec<(usize, String)>>,
    source: &str,
    rule: &str,
    category: &str,
    severity: &str,
    file: &str,
    line: usize,
    message: &str,
) -> Option<SecFinding> {
    let text = added.get(file)?.iter().find(|(n, _)| *n == line)?.1.clone();
    Some(SecFinding {
        key: finding_key(source, rule, file, &text),
        source: source.into(),
        rule: rule.into(),
        category: category.into(),
        severity: severity.into(),
        file: file.into(),
        line: Some(line),
        message: message.chars().take(500).collect(),
        fix: String::new(),
    })
}

/// ruff's `S` (bandit) rules: the OWASP category and whether it is exploitable as written.
pub fn ruff_class(code: &str) -> (&'static str, &'static str) {
    match code {
        "S602" | "S604" | "S605" | "S307" | "S608" => ("A05", "high"),
        "S501" | "S323" => ("A04", "high"),
        "S506" | "S301" | "S302" | "S403" => ("A08", "medium"),
        "S311" | "S324" | "S303" | "S304" | "S305" | "S413" => ("A04", "medium"),
        "S105" | "S106" | "S107" => ("A07", "medium"),
        "S201" => ("A02", "medium"),
        c if c.starts_with("S1") => ("A02", "low"),
        _ => ("A05", "medium"),
    }
}

fn ruff(c: &Ctx, added: &BTreeMap<String, Vec<(usize, String)>>, out: &mut SecReport) {
    let files: Vec<&String> = added
        .keys()
        .filter(|f| ext_of(f) == "py" && !is_test_path(f))
        .collect();
    if files.is_empty() {
        return;
    }
    if !(c.has)("ruff") {
        out.tools.push(tool(
            "ruff",
            "not_installed",
            false,
            "pipx install ruff — Python's security rules (S)",
        ));
        return;
    }
    let mut cmd = (c.cmd)("ruff");
    cmd.args([
        "check",
        "--select",
        "S",
        "--output-format",
        "json",
        "--no-cache",
        "--exit-zero",
        "--",
    ]);
    cmd.args(files.iter().map(|f| f.as_str()));
    match output(cmd, c.tree) {
        Ok((_, so, se)) => match serde_json::from_str::<Value>(&so) {
            Ok(Value::Array(items)) => {
                for i in items {
                    let code = i["code"].as_str().unwrap_or("");
                    let file = rel_to(c.tree, i["filename"].as_str().unwrap_or(""));
                    let line = i["location"]["row"].as_u64().unwrap_or(0) as usize;
                    let (cat, sev) = ruff_class(code);
                    let msg = format!("{code}: {}", i["message"].as_str().unwrap_or(""));
                    out.findings
                        .extend(on_added(added, "ruff", code, cat, sev, &file, line, &msg));
                }
                out.tools.push(tool("ruff", "ran", false, ""));
            }
            _ => out
                .tools
                .push(tool("ruff", "failed", false, &last_line(&se))),
        },
        Err(e) => out.tools.push(tool("ruff", "failed", false, &e)),
    }
}

fn gosec(c: &Ctx, added: &BTreeMap<String, Vec<(usize, String)>>, out: &mut SecReport) {
    if !added.keys().any(|f| ext_of(f) == "go" && !is_test_path(f)) {
        return;
    }
    if !(c.has)("gosec") {
        out.tools.push(tool(
            "gosec",
            "not_installed",
            false,
            "go install github.com/securego/gosec/v2/cmd/gosec@latest",
        ));
        return;
    }
    let mut cmd = (c.cmd)("gosec");
    cmd.args(["-fmt=json", "-quiet", "-no-fail", "./..."]);
    match output(cmd, c.tree) {
        Ok((_, so, se)) => match serde_json::from_str::<Value>(&so) {
            Ok(v) => {
                for i in v["Issues"].as_array().cloned().unwrap_or_default() {
                    let file = rel_to(c.tree, i["file"].as_str().unwrap_or(""));
                    let line = i["line"]
                        .as_str()
                        .and_then(|l| l.split('-').next())
                        .and_then(|l| l.parse().ok())
                        .unwrap_or(0);
                    let sev = match i["severity"].as_str().unwrap_or("") {
                        "HIGH" => "high",
                        "MEDIUM" => "medium",
                        _ => "low",
                    };
                    let rule = i["rule_id"].as_str().unwrap_or("G");
                    let cat = match rule {
                        "G201" | "G202" | "G204" | "G203" => "A05",
                        "G402" | "G401" | "G404" | "G405" | "G501" | "G505" => "A04",
                        "G101" => "A07",
                        "G107" => "A01",
                        "G304" | "G305" => "A01",
                        _ => "A05",
                    };
                    let msg = format!("{rule}: {}", i["details"].as_str().unwrap_or(""));
                    out.findings
                        .extend(on_added(added, "gosec", rule, cat, sev, &file, line, &msg));
                }
                out.tools.push(tool("gosec", "ran", false, ""));
            }
            Err(_) => out
                .tools
                .push(tool("gosec", "failed", false, &last_line(&se))),
        },
        Err(e) => out.tools.push(tool("gosec", "failed", false, &e)),
    }
}

fn semgrep(c: &Ctx, added: &BTreeMap<String, Vec<(usize, String)>>, out: &mut SecReport) {
    let files: Vec<&String> = added.keys().filter(|f| !is_test_path(f)).collect();
    if files.is_empty() {
        return;
    }
    let config = [".semgrep.yml", ".semgrep.yaml", ".semgrep"]
        .into_iter()
        .find(|p| c.tree.join(p).exists());
    if !(c.has)("semgrep") {
        out.tools.push(tool(
            "semgrep",
            "not_installed",
            false,
            "pipx install semgrep — with the repository's rules in .semgrep.yml",
        ));
        return;
    }
    let Some(config) = config else {
        out.tools.push(tool(
            "semgrep",
            "skipped",
            false,
            "no rules of the repository (.semgrep.yml): the registry's need the network",
        ));
        return;
    };
    let mut cmd = (c.cmd)("semgrep");
    cmd.args([
        "scan",
        "--config",
        config,
        "--json",
        "--metrics=off",
        "--disable-version-check",
        "--quiet",
        "--",
    ]);
    cmd.args(files.iter().map(|f| f.as_str()));
    match output(cmd, c.tree) {
        Ok((_, so, se)) => match serde_json::from_str::<Value>(&so) {
            Ok(v) => {
                for i in v["results"].as_array().cloned().unwrap_or_default() {
                    let file = rel_to(c.tree, i["path"].as_str().unwrap_or(""));
                    let line = i["start"]["line"].as_u64().unwrap_or(0) as usize;
                    let sev = match i["extra"]["severity"].as_str().unwrap_or("") {
                        "ERROR" => "high",
                        "WARNING" => "medium",
                        _ => "low",
                    };
                    let owasp = i["extra"]["metadata"]["owasp"].to_string();
                    let cat = (1..=10)
                        .map(|n| format!("A{n:02}"))
                        .find(|a| owasp.contains(a.as_str()))
                        .unwrap_or_else(|| "A05".into());
                    let rule = i["check_id"].as_str().unwrap_or("semgrep");
                    let msg = i["extra"]["message"].as_str().unwrap_or("");
                    out.findings.extend(on_added(
                        added, "semgrep", rule, &cat, sev, &file, line, msg,
                    ));
                }
                out.tools.push(tool("semgrep", "ran", false, config));
            }
            Err(_) => out
                .tools
                .push(tool("semgrep", "failed", false, &last_line(&se))),
        },
        Err(e) => out.tools.push(tool("semgrep", "failed", false, &e)),
    }
}

fn tool(name: &str, status: &str, required: bool, detail: &str) -> SecTool {
    SecTool {
        name: name.into(),
        status: status.into(),
        required,
        detail: detail.chars().take(500).collect(),
    }
}

/* ───── dependencies ───── */

/// The lock files whose packages are checked, and their ecosystem.
pub fn lock_kind(path: &str) -> Option<&'static str> {
    let name = path.rsplit('/').next().unwrap_or(path);
    match name {
        "Cargo.lock" => Some("cargo"),
        "package-lock.json" | "npm-shrinkwrap.json" => Some("npm"),
        "go.sum" => Some("go"),
        "poetry.lock" | "uv.lock" | "Pipfile.lock" => Some("python"),
        n if n.starts_with("requirements") && n.ends_with(".txt") => Some("python"),
        "pnpm-lock.yaml" | "yarn.lock" | "composer.lock" | "Gemfile.lock" => Some("other"),
        _ => None,
    }
}

/// The `(name, version)` packages a lock file pins (`None`: a format we do not read).
pub fn lock_packages(kind: &str, name: &str, text: &str) -> Option<BTreeSet<(String, String)>> {
    let mut out = BTreeSet::new();
    match (kind, name) {
        ("cargo", _) | ("python", "poetry.lock") | ("python", "uv.lock") => {
            // [[package]] name = "x" version = "y"
            let mut cur: Option<String> = None;
            for l in text.lines() {
                let l = l.trim();
                if l == "[[package]]" {
                    cur = None;
                } else if let Some(v) = l.strip_prefix("name = ") {
                    cur = Some(v.trim_matches('"').to_string());
                } else if let (Some(n), Some(v)) = (&cur, l.strip_prefix("version = ")) {
                    out.insert((n.clone(), v.trim_matches('"').to_string()));
                    cur = None;
                }
            }
        }
        ("npm", _) => {
            let v: Value = serde_json::from_str(text).ok()?;
            for (k, p) in v["packages"].as_object().cloned().unwrap_or_default() {
                if let (Some(n), Some(ver)) = (
                    k.rsplit("node_modules/").next().filter(|_| !k.is_empty()),
                    p["version"].as_str(),
                ) {
                    out.insert((n.to_string(), ver.to_string()));
                }
            }
        }
        ("go", _) => {
            for l in text.lines() {
                let mut w = l.split_whitespace();
                if let (Some(m), Some(v)) = (w.next(), w.next()) {
                    out.insert((m.to_string(), v.trim_end_matches("/go.mod").to_string()));
                }
            }
        }
        ("python", n) if n.ends_with(".txt") => {
            for l in text.lines() {
                let l = l.split('#').next().unwrap_or("").trim();
                if let Some((n, v)) = l.split_once("==") {
                    let n = n.split('[').next().unwrap_or(n).trim().to_ascii_lowercase();
                    let v = v.split([';', ' ']).next().unwrap_or("").trim();
                    out.insert((n, v.to_string()));
                }
            }
        }
        ("python", "Pipfile.lock") => {
            let v: Value = serde_json::from_str(text).ok()?;
            for sec in ["default", "develop"] {
                for (n, p) in v[sec].as_object().cloned().unwrap_or_default() {
                    if let Some(ver) = p["version"].as_str() {
                        out.insert((
                            n.to_ascii_lowercase(),
                            ver.trim_start_matches("==").to_string(),
                        ));
                    }
                }
            }
        }
        _ => return None,
    }
    Some(out)
}

/// A vulnerability found by a tool: `(id, package, version, severity, title, fixed)`.
type Vuln = (String, String, String, String, String, Vec<String>);

/// Parses `trivy fs --format json`, keeping the results of the lock file `target`.
pub fn parse_trivy(v: &Value, target: &str) -> Vec<Vuln> {
    let mut out = vec![];
    for r in v["Results"].as_array().cloned().unwrap_or_default() {
        let t = r["Target"].as_str().unwrap_or("");
        if !(t == target || t.ends_with(&format!("/{target}"))) {
            continue;
        }
        for x in r["Vulnerabilities"].as_array().cloned().unwrap_or_default() {
            out.push((
                x["VulnerabilityID"].as_str().unwrap_or("").into(),
                x["PkgName"].as_str().unwrap_or("").into(),
                x["InstalledVersion"].as_str().unwrap_or("").into(),
                x["Severity"].as_str().unwrap_or("").to_ascii_lowercase(),
                x["Title"].as_str().unwrap_or("").into(),
                x["FixedVersion"]
                    .as_str()
                    .map(|f| vec![f.to_string()])
                    .unwrap_or_default(),
            ));
        }
    }
    out
}

/// Parses `pip-audit --format json`: a list of `{name, version, vulns}`, or (other versions) an object with that list
/// under `dependencies`. pip-audit gives no severity: each vulnerability counts as `high`.
pub fn parse_pip_audit(v: &Value) -> Vec<Vuln> {
    let deps = v
        .as_array()
        .or_else(|| v["dependencies"].as_array())
        .cloned()
        .unwrap_or_default();
    let mut out = vec![];
    for d in deps {
        let (name, version) = (
            d["name"].as_str().unwrap_or("").to_string(),
            d["version"].as_str().unwrap_or("").to_string(),
        );
        for x in d["vulns"].as_array().cloned().unwrap_or_default() {
            let desc = x["description"].as_str().unwrap_or("");
            out.push((
                x["id"].as_str().unwrap_or("").into(),
                name.clone(),
                version.clone(),
                "high".into(),
                format!(
                    "{} (pip-audit gives no severity: counted as high)",
                    first_line(desc)
                ),
                strings(&x["fix_versions"]),
            ));
        }
    }
    out
}

fn first_line(s: &str) -> String {
    s.lines().next().unwrap_or("").chars().take(200).collect()
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

/// The severity of an osv-scanner vulnerability: the group's `max_severity` (a CVSS score), else the advisory's
/// `database_specific.severity`; unknown counts as `high` — never as low.
fn osv_severity(vuln: &Value, groups: &[Value]) -> String {
    let id = vuln["id"].as_str().unwrap_or("");
    let score = groups
        .iter()
        .find(|g| {
            g["ids"]
                .as_array()
                .is_some_and(|ids| ids.iter().any(|i| i.as_str() == Some(id)))
        })
        .and_then(|g| {
            g["max_severity"]
                .as_str()
                .and_then(|s| s.parse::<f64>().ok())
                .or_else(|| g["max_severity"].as_f64())
        });
    if let Some(s) = score {
        return if s >= 7.0 {
            "high"
        } else if s >= 4.0 {
            "medium"
        } else {
            "low"
        }
        .into();
    }
    match vuln["database_specific"]["severity"]
        .as_str()
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("critical" | "high") => "high".into(),
        Some("moderate" | "medium") => "medium".into(),
        Some("low") => "low".into(),
        _ => "high".into(),
    }
}

/// Parses `osv-scanner scan --format json -L <lock>`, keeping the results of the lock file `target`.
pub fn parse_osv(v: &Value, target: &str) -> Vec<Vuln> {
    let mut out = vec![];
    for r in v["results"].as_array().cloned().unwrap_or_default() {
        let path = r["source"]["path"].as_str().unwrap_or("");
        if !(path == target || path.ends_with(&format!("/{target}"))) {
            continue;
        }
        for p in r["packages"].as_array().cloned().unwrap_or_default() {
            let groups = p["groups"].as_array().cloned().unwrap_or_default();
            let (name, version) = (
                p["package"]["name"].as_str().unwrap_or("").to_string(),
                p["package"]["version"].as_str().unwrap_or("").to_string(),
            );
            for x in p["vulnerabilities"].as_array().cloned().unwrap_or_default() {
                let mut fixed: Vec<String> = vec![];
                for a in x["affected"].as_array().cloned().unwrap_or_default() {
                    for rg in a["ranges"].as_array().cloned().unwrap_or_default() {
                        for e in rg["events"].as_array().cloned().unwrap_or_default() {
                            if let Some(f) = e["fixed"].as_str() {
                                if !fixed.iter().any(|x| x == f) {
                                    fixed.push(f.into());
                                }
                            }
                        }
                    }
                }
                out.push((
                    x["id"].as_str().unwrap_or("").into(),
                    name.clone(),
                    version.clone(),
                    osv_severity(&x, &groups),
                    first_line(x["summary"].as_str().unwrap_or("")),
                    fixed,
                ));
            }
        }
    }
    out
}

fn sev_of(s: &str) -> &'static str {
    match s {
        "critical" | "high" => "high",
        "moderate" | "medium" => "medium",
        _ => "low",
    }
}

fn base_text(c: &Ctx, path: &str) -> String {
    crate::gitx::git(c.git_dir, &["show", &format!("{}:{path}", c.base)]).unwrap_or_default()
}

fn dependencies(c: &Ctx, changed: &[String], out: &mut SecReport) {
    for path in changed {
        let Some(kind) = lock_kind(path) else {
            continue;
        };
        let Ok(now) = std::fs::read_to_string(c.tree.join(path)) else {
            continue; // deleted
        };
        let name = path.rsplit('/').next().unwrap_or(path);
        let dir = c
            .tree
            .join(Path::new(path).parent().unwrap_or(Path::new("")));
        // the packages this change adds or upgrades (`None`: every package of the lock counts)
        let new: Option<BTreeSet<(String, String)>> = lock_packages(kind, name, &now).map(|n| {
            let was = lock_packages(kind, name, &base_text(c, path)).unwrap_or_default();
            n.difference(&was).cloned().collect()
        });
        if new.as_ref().is_some_and(|n| n.is_empty()) {
            out.tools.push(tool(
                &format!("dependencies · {path}"),
                "skipped",
                false,
                "no package added or upgraded",
            ));
            continue;
        }
        let (tool_name, vulns): (String, Result<Vec<Vuln>, String>) = if kind == "cargo"
            && (c.has)("cargo-audit")
        {
            let mut cmd = (c.cmd)("cargo");
            cmd.args(["audit", "--json", "--file", name]);
            (
                "cargo-audit".into(),
                output(cmd, &dir).and_then(|(_, so, se)| {
                    serde_json::from_str::<Value>(&so)
                        .map(|v| {
                            crate::deps::parse_cargo_audit(&v)
                                .into_iter()
                                .map(|x| (x.id, x.package, x.version, x.severity, x.title, x.fixed))
                                .collect()
                        })
                        .map_err(|_| last_line(&se))
                }),
            )
        } else if kind == "npm" && (c.has)("npm") {
            let mut cmd = (c.cmd)("npm");
            cmd.args(["audit", "--json", "--package-lock-only"]);
            (
                "npm-audit".into(),
                output(cmd, &dir).and_then(|(_, so, se)| {
                    match serde_json::from_str::<Value>(&so) {
                        Ok(v) if v.get("error").is_none() => Ok(crate::deps::parse_npm_audit(&v)
                            .into_iter()
                            .map(|x| (x.id, x.package, x.version, x.severity, x.title, x.fixed))
                            .collect()),
                        _ => Err(last_line(&se)),
                    }
                }),
            )
        } else if kind == "python" && name.starts_with("requirements") && (c.has)("pip-audit") {
            // only the pins: nothing is installed nor resolved
            let mut cmd = (c.cmd)("pip-audit");
            cmd.args([
                "-r",
                name,
                "--no-deps",
                "--disable-pip",
                "--format",
                "json",
                "--progress-spinner",
                "off",
            ]);
            (
                "pip-audit".into(),
                output(cmd, &dir).and_then(|(code, so, se)| match code {
                    0 | 1 => serde_json::from_str::<Value>(&so)
                        .map(|v| parse_pip_audit(&v))
                        .map_err(|_| last_line(&se)),
                    _ => Err(last_line(&se)),
                }),
            )
        } else if (c.has)("osv-scanner") && (kind != "go" || dir.join("go.mod").is_file()) {
            // osv-scanner reads a Go module by its go.mod, not the go.sum
            let lock = if kind == "go" { "go.mod" } else { name };
            let mut cmd = (c.cmd)("osv-scanner");
            cmd.args(["scan", "--format", "json", "-L", lock]);
            (
                "osv-scanner".into(),
                output(cmd, &dir).and_then(|(code, so, se)| match code {
                    0 | 1 => serde_json::from_str::<Value>(&so)
                        .map(|v| parse_osv(&v, lock))
                        .map_err(|_| last_line(&se)),
                    128 => Err(format!("osv-scanner found no packages in {lock}")),
                    _ => Err(last_line(&se)),
                }),
            )
        } else if (c.has)("trivy") {
            let mut cmd = (c.cmd)("trivy");
            cmd.args([
                "fs",
                "--scanners",
                "vuln",
                "--format",
                "json",
                "--quiet",
                "--skip-version-check",
                ".",
            ]);
            (
                "trivy".into(),
                output(cmd, &dir).and_then(|(_, so, se)| {
                    serde_json::from_str::<Value>(&so)
                        .map(|v| parse_trivy(&v, name))
                        .map_err(|_| last_line(&se))
                }),
            )
        } else {
            let hint = match kind {
                "cargo" => "cargo install cargo-audit (or osv-scanner, or trivy)",
                "npm" => "npm (or osv-scanner, or trivy)",
                "python" => "pipx install pip-audit (or osv-scanner, or trivy)",
                _ => "osv-scanner (google.github.io/osv-scanner) or trivy",
            };
            out.tools.push(tool(
                &format!("dependencies · {path}"),
                "not_installed",
                true,
                hint,
            ));
            out.findings.push(SecFinding {
                key: format!("sec:missing:{kind}:{path}"),
                source: "dxtutor".into(),
                rule: "sca-not-installed".into(),
                category: "A03".into(),
                severity: "high".into(),
                file: path.clone(),
                line: None,
                message: format!("the packages this change adds to {path} were not checked for known vulnerabilities: no tool is installed"),
                fix: format!("install {hint}, then review again — or accept the risk with a reason"),
            });
            continue;
        };
        match vulns {
            Ok(list) => {
                out.tools
                    .push(tool(&format!("{tool_name} · {path}"), "ran", true, ""));
                for (id, pkg, ver, sev, title, fixed) in list {
                    let counts = match &new {
                        Some(n) => n.iter().any(|(np, nv)| {
                            // a Go module is `v0.17.0` in the go.sum and `0.17.0` in osv-scanner
                            np.eq_ignore_ascii_case(&pkg)
                                && (ver.is_empty()
                                    || nv.trim_start_matches('v') == ver.trim_start_matches('v'))
                        }),
                        None => true,
                    };
                    if !counts {
                        continue;
                    }
                    // cargo-audit's warnings (unmaintained, unsound, yanked) are not vulnerabilities
                    let severity = if matches!(
                        sev.as_str(),
                        "unmaintained" | "unsound" | "yanked" | "notice"
                    ) {
                        "low"
                    } else {
                        sev_of(&sev)
                    };
                    out.findings.push(SecFinding {
                        key: format!("sec:sca:{id}:{pkg}@{ver}"),
                        source: tool_name.clone(),
                        rule: id.clone(),
                        category: "A03".into(),
                        severity: severity.into(),
                        file: path.clone(),
                        line: None,
                        message: format!("{pkg} {ver}: {title}").chars().take(500).collect(),
                        fix: if fixed.is_empty() {
                            "no fixed version: replace the package or accept the risk".into()
                        } else {
                            format!("upgrade to {}", fixed.join(" or "))
                        },
                    });
                }
            }
            Err(e) => {
                out.tools
                    .push(tool(&format!("{tool_name} · {path}"), "failed", true, &e));
                out.findings.push(SecFinding {
                    key: format!("sec:failed:{kind}:{path}"),
                    source: "dxtutor".into(),
                    rule: "sca-failed".into(),
                    category: "A03".into(),
                    severity: "high".into(),
                    file: path.clone(),
                    line: None,
                    message: format!("the vulnerability check of {path} failed ({tool_name}): {e}"),
                    fix: "fix the tool (its database may need the network) and review again — or accept the risk with a reason".into(),
                });
            }
        }
    }
}

/* ───── the whole analysis ───── */

/// The analysis of the candidate: our rules and the installed tools on the added lines, and the
/// dependencies the change adds. Never fails as a whole: what could not run is in `tools` (and, for a
/// required dependency check, a `high` finding).
pub fn scan(c: &Ctx) -> SecReport {
    scan_with(c, true)
}

/// S4b: only the code — our rules and the installed SAST tools on the added lines, without the dependency
/// check (it needs a person to accept what cannot be checked, which the integration gate offers). What the
/// end of a Co-Dev issue (`finish_issue`) is held on.
pub fn scan_code(c: &Ctx) -> SecReport {
    scan_with(c, false)
}

fn scan_with(c: &Ctx, deps: bool) -> SecReport {
    let mut out = SecReport::default();
    let diff = crate::gitx::git(
        c.git_dir,
        &[
            "diff",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "-U0",
            c.base,
            c.commit,
        ],
    )
    .unwrap_or_default();
    let added = added_lines(&diff);
    out.files = added.len();
    out.lines = added.values().map(Vec::len).sum();
    for (file, lines) in &added {
        out.findings.extend(check_lines(file, lines));
    }
    out.tools.push(tool(
        "dxtutor rules",
        "ran",
        true,
        &format!("{} rules", rules().len()),
    ));
    ruff(c, &added, &mut out);
    gosec(c, &added, &mut out);
    semgrep(c, &added, &mut out);
    let changed: Vec<String> = if !deps {
        vec![]
    } else {
        crate::gitx::git(
            c.git_dir,
            &[
                "diff",
                "--name-only",
                "--no-renames",
                "-z",
                c.base,
                c.commit,
            ],
        )
        .unwrap_or_default()
        .split('\0')
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
    };
    if deps {
        clippy::run(c, &added, &mut out);
        dependencies(c, &changed, &mut out);
    }
    // the same finding from two sources (our rule and ruff on one line) counts once: the worst
    out.findings.sort_by(|a, b| {
        (a.file.as_str(), a.line, rank(&a.severity)).cmp(&(
            b.file.as_str(),
            b.line,
            rank(&b.severity),
        ))
    });
    let mut seen: BTreeSet<String> = BTreeSet::new();
    out.findings.retain(|f| seen.insert(f.key.clone()));
    out
}

fn rank(s: &str) -> u8 {
    match s {
        "high" => 0,
        "medium" => 1,
        _ => 2,
    }
}

#[cfg(test)]
mod tests;

/* ───── S4b: the work of a Co-Dev session, while it is being written ───── */

/// The tree of a working folder as it is now: HEAD with what is not committed and the new files git does
/// not ignore, written through a private index (the person's index and stash do not change). Its id is
/// what [`Ctx::commit`] takes (`git diff` reads a tree as well as a commit).
pub fn worktree_snapshot(dir: &Path) -> Result<String, String> {
    let index = std::env::temp_dir().join(format!(
        "dxtutor-secscan-{}-{}.index",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    let idx = index.display().to_string();
    let env = [("GIT_INDEX_FILE", idx.as_str())];
    let out = crate::gitx::run(dir, &["read-tree", "HEAD"], &env)
        .and_then(|_| crate::gitx::run(dir, &["add", "-A", "--", "."], &env))
        .and_then(|_| crate::gitx::run(dir, &["write-tree"], &env));
    let _ = std::fs::remove_file(&index);
    let tree = out?.trim().to_string();
    if tree.is_empty() {
        return Err("git write-tree gave nothing".into());
    }
    Ok(tree)
}

/// Where the work of a session started: the fork point of the folder it works in (a Co-Dev worktree on the
/// issue's branch, or the project folder itself) with what the project folder has checked out — the base
/// the integration candidate will be compared with.
pub fn worktree_base(work: &Path, project: &Path) -> Result<String, String> {
    let head = crate::gitx::git(project, &["rev-parse", "--verify", "HEAD^{commit}"])?
        .trim()
        .to_string();
    if work == project {
        return Ok(head);
    }
    Ok(crate::gitx::git(work, &["merge-base", "HEAD", &head])?
        .trim()
        .to_string())
}

/// S4b: the lines a write call of the Co-Dev puts in a file — `write` (`content`), `edit` (`new_string`) and
/// `edit_lines` (`new_text` from `start`) — with their line numbers as well as they can be known (`current`:
/// the file as it is on disk now, after the call or, in a review of hunks, before it). Lines that the call
/// only keeps (`old_string`'s, or a rewritten file's that were there) are not counted. `None`: not a write.
pub fn call_lines(
    tool: &str,
    input: &Value,
    current: Option<&str>,
) -> Option<(String, Vec<(usize, String)>)> {
    let path = input["path"].as_str()?.trim().to_string();
    if path.is_empty() {
        return None;
    }
    let numbered = |text: &str, first: usize, keep: &BTreeSet<&str>| -> Vec<(usize, String)> {
        text.lines()
            .enumerate()
            .filter(|(_, l)| !l.trim().is_empty() && !keep.contains(l.trim()))
            .map(|(i, l)| (first + i, l.to_string()))
            .collect()
    };
    let lines = match tool {
        "write" => {
            let content = input["content"].as_str()?;
            // a file that existed: only what is new in it (the rest was already there)
            let keep: BTreeSet<&str> = current
                .filter(|c| *c != content)
                .map(|c| c.lines().map(str::trim).collect())
                .unwrap_or_default();
            numbered(content, 1, &keep)
        }
        "edit" => {
            let new = input["new_string"].as_str()?;
            let old = input["old_string"].as_str().unwrap_or("");
            let keep: BTreeSet<&str> = old.lines().map(str::trim).collect();
            // where it is (or will be) in the file: after the call `new` is there; in a review, `old` still is
            let at = current
                .and_then(|c| {
                    c.find(new)
                        .filter(|_| !new.is_empty())
                        .or_else(|| (!old.is_empty()).then(|| c.find(old)).flatten())
                        .map(|i| c[..i].matches('\n').count() + 1)
                })
                .unwrap_or(1);
            numbered(new, at, &keep)
        }
        "edit_lines" => {
            let new = input["new_text"].as_str()?;
            let start = input["start"].as_u64().unwrap_or(1).max(1) as usize;
            let keep: BTreeSet<&str> = input["anchor"]
                .as_str()
                .map(|a| a.lines().map(str::trim).collect())
                .unwrap_or_default();
            numbered(new, start, &keep)
        }
        _ => return None,
    };
    Some((path, lines))
}
