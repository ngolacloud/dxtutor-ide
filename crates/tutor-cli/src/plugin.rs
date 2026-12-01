//! `dxt plugin …` — instalar, listar, remover, validar e criar plugins de curso.
//!
//! Usa o mesmo registo que a app desktop (`tutor_plugins::Store`), por isso um plugin
//! instalado aqui aparece no Learning Track da app, e vice-versa.

use std::path::{Path, PathBuf};

use anyhow::{anyhow, bail, Result};
use tutor_core::grade::{CheckLine, CheckVerdict};
use tutor_course_env as course_env;
use tutor_plugins::{
    scaffold, validate_dir, Source, Store, Taken, OFFICIAL_ORG, OFFICIAL_REPO_PREFIX,
};

const HOST_VERSION: &str = env!("CARGO_PKG_VERSION");

pub const HELP: &str = "\
dxt plugin — course plugins

  dxt plugin install <source>     install or update a plugin
  dxt plugin list                 list installed plugins
  dxt plugin remove <id>          uninstall a plugin
  dxt plugin validate [dir] [--strict]
                                  check a plugin folder (--strict: warnings fail too)
  dxt plugin new <id> <Name> <ext> [dir]
                                  create a new course plugin skeleton
  dxt plugin test [dir] [--only <unit-id-prefix>] [--verbose] [--grader <file>]
                                  in the course's container, run every drill, and grade every
                                  challenge with its reference solution (must pass) and starter
                                  (must fail); --grader <file> mounts another dxtutor-grade over
                                  the image's (for who develops it)
  dxt plugin prepare [dir]        build the image of the course's .devcontainer (the one step
                                  that downloads); grading then runs offline in it

Sources:
  python                          official course (github.com/ngolacloud/dxtutor-course-python)
  owner/repo[@ref]                a GitHub repository, optionally at a tag or branch
  https://github.com/owner/repo   same, as a URL
  https://host/plugin.zip         a zip over HTTPS
  ./folder  |  ./plugin.zip       a local folder or zip (for course authors)

A course is graded only in the container of its .devcontainer/ (ADR-0008). Plugins are stored in
$DXTUTOR_PLUGINS_DIR or the user data folder, shared with the app.";

pub fn run(args: &[String]) -> Result<()> {
    let sub = args.first().map(String::as_str).unwrap_or("help");
    let rest = &args[args.len().min(1)..];
    match sub {
        "install" | "add" => install(rest),
        "list" | "ls" => list(),
        "remove" | "rm" | "uninstall" => remove(rest),
        "validate" | "check" => validate(rest),
        "new" | "init" => new(rest),
        "test" => test(rest),
        "prepare" => prepare(rest),
        "-h" | "--help" | "help" => {
            println!("{HELP}");
            Ok(())
        }
        other => bail!("unknown plugin command: {other}\n\n{HELP}"),
    }
}

fn store() -> Result<Store> {
    Store::open_default().map_err(|e| anyhow!(e))
}

fn install(args: &[String]) -> Result<()> {
    let spec = args
        .first()
        .ok_or_else(|| anyhow!("usage: dxt plugin install <source>"))?;
    let source = Source::parse(spec).map_err(|e| anyhow!(e))?;
    if let Some(url) = source.download_url() {
        println!("Downloading {url}");
    }
    let store = store()?;
    let out = store
        .install(&source, HOST_VERSION)
        .map_err(|e| anyhow!(e))?;
    for n in &out.notes {
        println!("  note: {n}");
    }
    for w in &out.warnings {
        println!("  warning: {w}");
    }
    match &out.replaced {
        Some(old) => println!("Updated {} {} → {}", out.entry.id, old, out.entry.version),
        None => println!("Installed {} {}", out.entry.id, out.entry.version),
    }
    println!(
        "  {} {} · courses: {}",
        out.language.icon,
        out.language.name,
        out.course_ids.join(", ")
    );
    println!("  in {}", store.root().join(&out.entry.id).display());
    Ok(())
}

fn list() -> Result<()> {
    let store = store()?;
    let items = store.list();
    if items.is_empty() {
        println!("No plugins installed. Try: dxt plugin install <language>  (from github.com/{OFFICIAL_ORG}/{OFFICIAL_REPO_PREFIX}<language>)");
        return Ok(());
    }
    for it in items {
        match (&it.manifest, &it.error) {
            (Some(m), _) => println!(
                "{:<14} {:<9} {} {:<12} {}",
                it.entry.id, it.entry.version, m.language.icon, m.language.name, it.entry.source
            ),
            (None, Some(e)) => println!("{:<14} {:<9} BROKEN: {e}", it.entry.id, it.entry.version),
            (None, None) => {}
        }
    }
    println!("\n{}", store.root().display());
    Ok(())
}

fn remove(args: &[String]) -> Result<()> {
    let id = args
        .first()
        .ok_or_else(|| anyhow!("usage: dxt plugin remove <id>"))?;
    let e = store()?.remove(id).map_err(|e| anyhow!(e))?;
    println!("Removed {} {}", e.id, e.version);
    Ok(())
}

fn validate(args: &[String]) -> Result<()> {
    let strict = args.iter().any(|a| a == "--strict");
    let dir = args
        .iter()
        .find(|a| !a.starts_with("--"))
        .map(String::as_str)
        .unwrap_or(".");
    // O registo local de quem valida não interessa ao CI de um repositório de cursos: nenhum id está ocupado.
    let report = validate_dir(Path::new(dir), HOST_VERSION, &Taken::default());
    for n in &report.notes {
        println!("note:    {n}");
    }
    for w in &report.warnings {
        println!("warning: {w}");
    }
    for e in &report.errors {
        println!("error:   {e}");
    }
    let steps: usize = report
        .courses
        .iter()
        .flat_map(|c| &c.units)
        .map(|u| u.steps.len())
        .sum();
    let units: usize = report.courses.iter().map(|c| c.units.len()).sum();
    if !report.ok() || (strict && !report.warnings.is_empty()) {
        bail!(
            "{} error(s), {} warning(s){}",
            report.errors.len(),
            report.warnings.len(),
            if strict { " (strict)" } else { "" }
        );
    }
    let m = report.manifest.expect("valid report has a manifest");
    println!(
        "OK  {} {} — {} course(s), {units} units, {steps} steps, {} warning(s)",
        m.id,
        m.version,
        report.courses.len(),
        report.warnings.len()
    );
    Ok(())
}

fn new(args: &[String]) -> Result<()> {
    let [id, name, ext, ..] = args else {
        bail!(
            "usage: dxt plugin new <id> <Name> <ext> [dir]   e.g. dxt plugin new kotlin Kotlin kt"
        );
    };
    let dir = args.get(3).cloned().unwrap_or_else(|| id.clone());
    let p = scaffold::NewPlugin {
        id,
        name,
        extension: ext,
        engine: HOST_VERSION,
    };
    let files = scaffold::create(Path::new(&dir), &p).map_err(|e| anyhow!(e))?;
    for f in &files {
        println!("  created {}", f.display());
    }
    println!("\nNext: edit courses/{id}.toml, then `dxt plugin validate {dir}`.");
    Ok(())
}

/// `dxt plugin test`: prova o conteúdo com o avaliador REAL, no contentor do curso (ADR-0008). Cada drill tem de correr
/// (saída 0); cada desafio tem de passar com o gabarito e falhar com o starter (senão os testes ocultos não provam
/// nada). Num passo de PROJECTO, o mesmo com conjuntos de ficheiros. É o que o CI de um curso deve correr.
fn test(args: &[String]) -> Result<()> {
    let mut dir = ".";
    let mut only: Option<&str> = None;
    let mut verbose = false;
    let mut grader: Option<PathBuf> = None;
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--only" => only = it.next().map(String::as_str),
            "--verbose" => verbose = true,
            "--host" | "--keep-cluster" => bail!(
                "{a} is gone (ADR-0008 F4c): a course is tested in its container, where it is graded"
            ),
            "--grader" => {
                grader = Some(PathBuf::from(
                    it.next().ok_or_else(|| anyhow!("--grader needs a file"))?,
                ))
            }
            s if !s.starts_with("--") => dir = s,
            _ => {}
        }
    }
    let courses = valid_courses(dir)?;
    test_in_container(Path::new(dir), &courses, only, verbose, grader)
}

/// The courses of a valid plugin with a `.devcontainer/` (the only place a course is graded).
fn valid_courses(dir: &str) -> Result<Vec<tutor_core::Course>> {
    let report = validate_dir(Path::new(dir), HOST_VERSION, &Taken::default());
    if !report.ok() {
        for e in &report.errors {
            println!("error:   {e}");
        }
        bail!("the plugin is not valid; fix it first (dxt plugin validate)");
    }
    if !Path::new(dir).join(".devcontainer").is_dir() {
        bail!("{dir} has no .devcontainer/: since ADR-0008 a course is graded only in its own container. Add one (see docs/plugins/README.md) and run `dxt plugin prepare {dir}`");
    }
    Ok(report.courses)
}

/// `dxt plugin prepare`: builds the image of the course's `.devcontainer/` — the one step that downloads (the same
/// command the app shows in its approval dialog). Grading then runs offline in it.
fn prepare(args: &[String]) -> Result<()> {
    let dir = args
        .iter()
        .find(|a| !a.starts_with("--"))
        .map(String::as_str)
        .unwrap_or(".");
    let courses = valid_courses(dir)?;
    build_image(Path::new(dir), &courses)
}

/// The container runtime of this machine (`DXTUTOR_COURSE_RUNTIME` chooses another).
fn course_runtime() -> Result<course_env::Runtime> {
    course_env::runtime(&std::env::vars().collect()).map_err(|e| anyhow!(e))
}

fn env_of(dir: &Path, course: &tutor_core::Course) -> Result<course_env::CourseEnv> {
    let dir = dir.canonicalize()?;
    course_env::of_dir(&dir, &course.id).map_err(|e| anyhow!("{e}"))
}

/// `dxt plugin prepare` of a course with a `.devcontainer/`: builds its image (the same command
/// the app shows in its approval dialog).
fn build_image(dir: &Path, courses: &[tutor_core::Course]) -> Result<()> {
    let rt = course_runtime()?;
    for course in courses {
        let env = env_of(dir, course)?;
        let plan = course_env::plan(&rt, &env);
        println!(
            "{} — building its image\nimages: {}\n{plan}\n",
            course.id,
            env.bases.join(", ")
        );
        let t0 = std::time::Instant::now();
        let built = course_env::build(&rt, &env, &plan, course_env::BUILD_TIMEOUT)
            .map_err(|e| anyhow!("{e}"))?;
        if !built.ok {
            println!("{}", built.output);
            bail!("building the image of `{}` failed", course.id);
        }
        println!(
            "OK  {} built in {:.1} s with {} ({})",
            course.id,
            t0.elapsed().as_secs_f64(),
            rt.name,
            env.tag
        );
    }
    Ok(())
}

/// `dxt plugin test` of a course with a `.devcontainer/`: the grader of its image proves every
/// step, with the same container options a learner's submission runs with.
fn test_in_container(
    dir: &Path,
    courses: &[tutor_core::Course],
    only: Option<&str>,
    verbose: bool,
    grader: Option<PathBuf>,
) -> Result<()> {
    let rt = course_runtime()?;
    let grader = grader.map(|g| g.canonicalize()).transpose()?;
    let mut failures = 0usize;
    for course in courses {
        let env = env_of(dir, course)?;
        if !course_env::image_ready(&rt, &env) {
            bail!(
                "the image of `{}` is not built: run `dxt plugin prepare {}` first (it downloads it once)",
                course.id,
                dir.display()
            );
        }
        println!(
            "{} — in its container ({}, {})",
            course.id, rt.name, env.tag
        );
        let opts = course_env::CheckOptions {
            only: only.map(str::to_string),
            verbose,
            grader: grader.clone(),
            idle: course_env::grade_timeout(course.build.timeout_secs) * 2,
        };
        let mut unit = String::new();
        failures += course_env::check(&rt, &env, &opts, &mut |line| match line {
            CheckLine::Course { about, .. } => println!("{about}"),
            CheckLine::Step(s) => {
                if s.unit != unit {
                    println!("{}", s.unit);
                    unit = s.unit.clone();
                }
                if !s.detail.is_empty() {
                    println!("{}", s.detail);
                }
                let (mark, sep) = match s.verdict {
                    CheckVerdict::Passed => ("✓", " "),
                    CheckVerdict::Failed => ("✗", " — "),
                    CheckVerdict::Skipped => ("-", " skipped: "),
                };
                println!(
                    "  {mark} {:<9} {}{sep}{} [{:.1} s]",
                    s.kind, s.step, s.note, s.secs
                );
            }
            CheckLine::Done {
                passed,
                failed,
                skipped,
                grader,
            } => println!("\n{passed} ok, {failed} failed, {skipped} skipped ({grader})"),
        })
        .map_err(|e| anyhow!("{e}"))?;
    }
    if failures > 0 {
        bail!("{failures} step(s) failed");
    }
    Ok(())
}
