//! Under the hood of Java (ADR-0018 G9b): the bytecode each source line becomes. The file is compiled by the JDK's
//! `javac` in a folder of its own and read with `javap -c -l`; the program never runs, and no annotation processor does.
//!
//! Only the file on screen is compiled: one that uses other classes of its project gets `javac`'s own errors.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::hood::{Bytecode, LineOps};

fn failed(notes: impl Into<String>) -> Bytecode {
    Bytecode {
        notes: notes.into(),
        ..Default::default()
    }
}

/// The folder with this machine's `javac` and `javap`: `JAVA_HOME`, the `PATH`, the places the Java plugin knows, and
/// Homebrew's versioned kegs (`openjdk@21`), which are never on the `PATH`.
fn jdk_bin() -> Option<PathBuf> {
    let has = |d: &PathBuf| d.join("javac").is_file() && d.join("javap").is_file();
    let home = std::env::var_os("JAVA_HOME")
        .filter(|h| !h.is_empty())
        .map(|h| PathBuf::from(h).join("bin"));
    let path = crate::plugin::find_on_path("javac").and_then(|p| Some(p.parent()?.to_path_buf()));
    home.into_iter()
        .chain(path)
        .chain(crate::plugin::hint_dirs_of("java"))
        .chain(kegs(Path::new("/opt/homebrew/opt")))
        .chain(kegs(Path::new("/usr/local/opt")))
        .find(has)
}

/// `openjdk@N/bin`, the newest first.
fn kegs(opt: &Path) -> Vec<PathBuf> {
    let mut found: Vec<(u32, PathBuf)> = std::fs::read_dir(opt)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let n = e
                .file_name()
                .to_str()?
                .strip_prefix("openjdk@")?
                .parse()
                .ok()?;
            Some((n, e.path().join("bin")))
        })
        .collect();
    found.sort_by_key(|(n, _)| std::cmp::Reverse(*n));
    found.into_iter().map(|(_, p)| p).collect()
}

/// `javac` wants a public class in a file of its own name. The name comes from the page: anything but a plain Java
/// file name is `Main.java`.
fn file_name(name: &str) -> &str {
    let plain = name.strip_suffix(".java").is_some_and(|s| {
        !s.is_empty()
            && s.len() <= 200
            && s.chars()
                .all(|c| c.is_alphanumeric() || c == '_' || c == '$' || c == '-')
            && !s.starts_with('-')
    });
    if plain {
        name
    } else {
        "Main.java"
    }
}

/// The bytecode of each line of a Java file, per method.
pub fn java_bytecode(name: &str, code: &str) -> Bytecode {
    match jdk_bin() {
        Some(bin) => with_jdk(&bin, name, code),
        None => failed(
            "No JDK was found on this machine (javac and javap). Install one, or set JAVA_HOME.",
        ),
    }
}

fn with_jdk(bin: &Path, name: &str, code: &str) -> Bytecode {
    let run = || -> std::io::Result<Bytecode> {
        let dir = tempfile::tempdir()?;
        let out = dir.path().join("out");
        std::fs::create_dir(&out)?;
        let file = file_name(name);
        std::fs::write(dir.path().join(file), code)?;
        let javac = Command::new(bin.join("javac"))
            .args([
                "-g:lines",
                "-proc:none",
                "-nowarn",
                "-encoding",
                "UTF-8",
                "-cp",
                "out",
                "-d",
                "out",
                file,
            ])
            .current_dir(dir.path())
            .output()?;
        if !javac.status.success() {
            return Ok(failed(String::from_utf8_lossy(&javac.stderr).trim()));
        }
        let mut classes = Vec::new();
        class_files(&out, &mut classes)?;
        classes.sort();
        if classes.is_empty() {
            return Ok(failed("This file declares no class."));
        }
        let javap = Command::new(bin.join("javap"))
            .args([
                "-J-Dfile.encoding=UTF-8",
                "-J-Dstdout.encoding=UTF-8",
                "-c",
                "-l",
                "-p",
            ])
            .args(&classes)
            .current_dir(&out)
            .output()?;
        if !javap.status.success() {
            return Ok(failed(String::from_utf8_lossy(&javap.stderr).trim()));
        }
        let version = Command::new(bin.join("javac")).arg("-version").output()?;
        // JDK 8 writes its version to stderr
        let said = [version.stdout, version.stderr].concat();
        Ok(Bytecode {
            ok: true,
            version: String::from_utf8_lossy(&said)
                .lines()
                .find_map(|l| l.strip_prefix("javac "))
                .unwrap_or("")
                .trim()
                .to_string(),
            lines: parse_javap(&String::from_utf8_lossy(&javap.stdout)),
            notes: String::new(),
        })
    };
    run().unwrap_or_else(|e| failed(e.to_string()))
}

fn class_files(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for e in std::fs::read_dir(dir)?.flatten() {
        let p = e.path();
        if p.is_dir() {
            class_files(&p, out)?;
        } else if p.extension().is_some_and(|x| x == "class") {
            out.push(p);
        }
    }
    Ok(())
}

/// `public static int fact(int) throws X;` of `Main` → `Main.fact(int)`; a constructor stays `Main(int)`.
fn scope_of(class: &str, decl: &str) -> String {
    let decl = decl.trim().trim_end_matches(';');
    let Some(open) = decl.find('(') else {
        return format!("{class}.static {{}}");
    };
    let start = decl[..open].rfind(' ').map_or(0, |i| i + 1);
    let end = decl[open..].find(')').map_or(decl.len(), |i| open + i + 1);
    let short = |s: &str| s.rsplit('.').next().unwrap_or(s).to_string();
    let name = short(&decl[start..open]);
    let args: Vec<String> = decl[open + 1..end.saturating_sub(1).max(open + 1)]
        .split(", ")
        .map(short)
        .collect();
    let call = format!("{name}({})", args.join(", "));
    if name == class {
        call
    } else {
        format!("{class}.{call}")
    }
}

/// `invokestatic  #7                  // Method fact:(I)I` → `invokestatic Method fact:(I)I`: the number is an index
/// into the class's constant pool, and the comment is what it holds.
fn op_text(op: &str) -> String {
    let (name, rest) = op.split_once(char::is_whitespace).unwrap_or((op, ""));
    let rest = rest.trim();
    let what = match rest.split_once("// ") {
        Some((_, held)) if rest.starts_with('#') => held.trim(),
        _ => rest,
    };
    format!("{name} {what}").trim_end().to_string()
}

/// Reads `javap -c -l`: each method's instructions, given to the line whose range of the `LineNumberTable` holds them.
fn parse_javap(text: &str) -> Vec<LineOps> {
    #[derive(PartialEq)]
    enum At {
        Outside,
        Code,
        Switch,
        Lines,
    }
    let mut by: BTreeMap<(u32, usize), LineOps> = BTreeMap::new();
    let (mut class, mut scope) = (String::new(), String::new());
    let mut order = 0;
    let mut ops: Vec<(u32, String)> = Vec::new();
    let mut table: Vec<(u32, u32)> = Vec::new();
    let mut at = At::Outside;

    let mut flush =
        |scope: &str, order: usize, ops: &mut Vec<(u32, String)>, table: &mut Vec<(u32, u32)>| {
            table.sort_unstable();
            for (pc, op) in ops.drain(..) {
                let Some((_, line)) = table.iter().rev().find(|(start, _)| *start <= pc) else {
                    continue;
                };
                by.entry((*line, order))
                    .or_insert_with(|| LineOps {
                        line: *line,
                        scope: scope.to_string(),
                        ops: Vec::new(),
                    })
                    .ops
                    .push(format!("{pc}: {op}"));
            }
            table.clear();
        };

    for raw in text.lines() {
        let l = raw.trim();
        let indent = raw.len() - raw.trim_start().len();
        if at == At::Switch {
            // `1: 80`, `default: 91`, `}`: the targets of a switch, part of the instruction above
            if let Some((_, op)) = ops.last_mut() {
                op.push_str(if l == "}" { " }" } else { " " });
                if l != "}" {
                    op.push_str(&l.split_whitespace().collect::<Vec<_>>().join(" "));
                }
            }
            if l == "}" {
                at = At::Code;
            }
            continue;
        }
        if indent == 0 && l.ends_with('{') {
            let mut words = l.split_whitespace();
            words.find(|w| matches!(*w, "class" | "interface"));
            let full = words.next().unwrap_or("");
            let full = full.split('<').next().unwrap_or(full);
            class = full.rsplit('.').next().unwrap_or(full).to_string();
        } else if indent == 2 && l.ends_with(';') {
            flush(&scope, order, &mut ops, &mut table);
            order += 1;
            scope = scope_of(&class, l);
            at = At::Outside;
        } else if l == "Code:" {
            at = At::Code;
        } else if l == "LineNumberTable:" {
            at = At::Lines;
        } else if l.ends_with("able:") {
            at = At::Outside;
        } else if at == At::Lines {
            let entry = l
                .strip_prefix("line ")
                .and_then(|x| x.split_once(": "))
                .and_then(|(line, pc)| Some((pc.parse().ok()?, line.parse().ok()?)));
            table.extend(entry);
        } else if at == At::Code {
            if let Some((pc, op)) = l
                .split_once(": ")
                .and_then(|(pc, op)| Some((pc.parse().ok()?, op)))
            {
                if op.starts_with("tableswitch") || op.starts_with("lookupswitch") {
                    let name = op.split_whitespace().next().unwrap_or(op);
                    ops.push((pc, format!("{name} {{")));
                    at = At::Switch;
                } else {
                    ops.push((pc, op_text(op)));
                }
            }
        }
    }
    flush(&scope, order, &mut ops, &mut table);
    by.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const JAVAP: &str = r#"Compiled from "Main.java"
public final class shop.Main<T> extends java.lang.Object {
  private final double r;

  shop.Main(double);
    Code:
       0: aload_0
       1: invokespecial #1                  // Method java/lang/Object."<init>":()V
       4: return
    LineNumberTable:
      line 3: 0

  static int fact(int, java.lang.String) throws java.io.IOException;
    Code:
       0: iload_0
       1: ldc           #46                 // String 7: // x {
       3: iinc          2, 1
       6: lookupswitch  { // 2
                     1: 80
               default: 91
          }
      80: goto          91
      91: ireturn
    Exception table:
       from    to  target type
           0     6    80   Class java/lang/Exception
    LineNumberTable:
      line 9: 0
      line 10: 6
      line 9: 91
    LocalVariableTable:
      Start  Length  Slot  Name   Signature
          0      18     0     n   I

  static {};
    Code:
       0: return
    LineNumberTable:
      line 1: 0
}
"#;

    #[test]
    fn javap_is_read_by_line_and_method() {
        let got: Vec<(u32, String, Vec<String>)> = parse_javap(JAVAP)
            .into_iter()
            .map(|l| (l.line, l.scope, l.ops))
            .collect();
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert_eq!(
            got,
            vec![
                (1, "Main.static {}".into(), s(&["0: return"])),
                (
                    3,
                    "Main(double)".into(),
                    s(&[
                        "0: aload_0",
                        "1: invokespecial Method java/lang/Object.\"<init>\":()V",
                        "4: return"
                    ])
                ),
                (
                    9,
                    "Main.fact(int, String)".into(),
                    s(&[
                        "0: iload_0",
                        "1: ldc String 7: // x {",
                        "3: iinc 2, 1",
                        "91: ireturn"
                    ])
                ),
                (
                    10,
                    "Main.fact(int, String)".into(),
                    s(&["6: lookupswitch { 1: 80 default: 91 }", "80: goto 91"])
                ),
            ]
        );
    }

    #[test]
    fn the_file_name_is_never_a_path_nor_an_option() {
        assert_eq!(file_name("Shop.java"), "Shop.java");
        assert_eq!(file_name("package-info.java"), "package-info.java");
        for bad in [
            "../Shop.java",
            "a/B.java",
            "-J-x.java",
            "@args.java",
            ".java",
            "Shop.txt",
            "",
        ] {
            assert_eq!(file_name(bad), "Main.java", "{bad}");
        }
    }

    #[test]
    fn the_newest_keg_comes_first() {
        let d = tempfile::tempdir().unwrap();
        for n in ["openjdk@8", "openjdk@21", "openjdk", "openssl@3"] {
            std::fs::create_dir(d.path().join(n)).unwrap();
        }
        let names: Vec<_> = kegs(d.path())
            .iter()
            .map(|p| p.strip_prefix(d.path()).unwrap().display().to_string())
            .collect();
        assert_eq!(names, ["openjdk@21/bin", "openjdk@8/bin"]);
    }

    #[test]
    fn real_java_bytecode() {
        if jdk_bin().is_none() {
            eprintln!("skipped: no JDK");
            return;
        }
        let code = "package shop;\n\npublic class Till {\n    static int total(int a, int b) {\n        return a * b;\n    }\n    public static void main(String[] args) {\n        Runnable r = () -> System.out.println(\"olá\");\n        r.run();\n    }\n}\n";
        let b = java_bytecode("Till.java", code);
        assert!(b.ok, "{}", b.notes);
        assert!(
            b.version.starts_with(|c: char| c.is_ascii_digit()),
            "{}",
            b.version
        );
        let l5 = b.lines.iter().find(|l| l.line == 5).expect("line 5");
        assert_eq!(l5.scope, "Till.total(int, int)");
        assert_eq!(
            l5.ops,
            ["0: iload_0", "1: iload_1", "2: imul", "3: ireturn"]
        );
        // the lambda is a method of its own, on the same line
        let l8: Vec<_> = b.lines.iter().filter(|l| l.line == 8).collect();
        assert_eq!(l8.len(), 2, "{l8:?}");
        assert!(
            l8.iter()
                .any(|l| l.ops.iter().any(|o| o.contains("String olá"))),
            "{l8:?}"
        );
        let bad = java_bytecode("Till.java", "class Till { int x = \"no\"; }");
        assert!(
            !bad.ok && bad.notes.contains("Till.java:1"),
            "{}",
            bad.notes
        );
        assert!(!java_bytecode("Till.java", "// nothing\n").ok);
    }
}
