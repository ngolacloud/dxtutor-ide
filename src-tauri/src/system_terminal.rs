//! «Open in the system terminal»: a folder of the open workspace in the terminal the system has, outside dxtutor.
//!
//! The program is one of the list below, never a name the page sends, and the folder is an argument (or the working
//! directory) of its own: no shell reads it. The guard checks `root` ([`crate::grants`]); here the folder must be inside it.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// What to start: the program, its arguments, and the name to say.
#[derive(Debug, PartialEq, Eq)]
struct Launch {
    program: String,
    args: Vec<String>,
}

fn launch(program: &str, args: &[&str]) -> Launch {
    Launch {
        program: program.into(),
        args: args.iter().map(|a| (*a).to_string()).collect(),
    }
}

/// The terminals to try on `os`, the first that starts wins. Every one of them also starts in `dir`; the ones that hand
/// the work to a server already running (`gnome-terminal`, `wt`) are told the folder.
fn launches(os: &str, dir: &str) -> Vec<Launch> {
    match os {
        "macos" => vec![launch("/usr/bin/open", &["-a", "Terminal", dir])],
        "windows" => vec![
            launch("wt.exe", &["-d", dir]),
            launch("pwsh.exe", &[]),
            launch("powershell.exe", &[]),
        ],
        _ => {
            let workdir = format!("--working-directory={dir}");
            vec![
                // the person's (or the distribution's) choice
                launch("xdg-terminal-exec", &[]),
                launch("x-terminal-emulator", &[]),
                launch("gnome-terminal", &[&workdir]),
                launch("konsole", &["--workdir", dir]),
                launch("xfce4-terminal", &[&workdir]),
                launch("kitty", &[]),
                launch("alacritty", &[]),
                launch("foot", &[]),
                launch("xterm", &[]),
            ]
        }
    }
}

/// `dir` as the folder it is on disk, when it is `root` or inside it.
fn inside(root: &Path, dir: &Path) -> Result<PathBuf, String> {
    let (r, d) = (crate::grants::resolve(root)?, crate::grants::resolve(dir)?);
    if !d.starts_with(&r) {
        return Err(format!(
            "{}: {} is not inside the open folder",
            crate::grants::NOT_OPENED,
            d.display()
        ));
    }
    if !d.is_dir() {
        return Err(format!("{}: not a folder", d.display()));
    }
    Ok(d)
}

fn start(l: &Launch, dir: &Path) -> Result<(), String> {
    let mut c = Command::new(&l.program);
    c.args(&l.args)
        .current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0000_0010); // CREATE_NEW_CONSOLE: a window of its own
    }
    let mut child = c.spawn().map_err(|e| format!("{}: {e}", l.program))?;
    if cfg!(target_os = "macos") {
        // `open` ends at once and says whether the app was found
        let done = child.wait().map_err(|e| e.to_string())?;
        return done
            .success()
            .then_some(())
            .ok_or_else(|| format!("{}: {done}", l.program));
    }
    // the terminal lives on its own; reaped when it closes
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// Open `dir` (the open folder `root`, or one inside it) in the system's terminal. The name of what was started.
#[tauri::command]
pub async fn open_system_terminal(root: String, dir: String) -> Result<String, String> {
    let dir = inside(Path::new(&root), Path::new(&dir))?;
    // a non-UTF-8 folder still reaches the ones that only take the working directory
    let text = dir.to_string_lossy().into_owned();
    let mut why = Vec::new();
    for l in launches(std::env::consts::OS, &text) {
        match start(&l, &dir) {
            Ok(()) => {
                let name = l.args.get(1).filter(|_| cfg!(target_os = "macos"));
                return Ok(name.unwrap_or(&l.program).clone());
            }
            Err(e) => why.push(e),
        }
    }
    Err(format!("no terminal started: {}", why.join("; ")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folder_is_one_argument_whatever_it_is_called() {
        let odd = "/w/a b; rm -rf $(x) \"q\"";
        assert_eq!(
            launches("macos", odd),
            [launch("/usr/bin/open", &["-a", "Terminal", odd])]
        );
        for os in ["linux", "windows", "macos"] {
            for l in launches(os, odd) {
                assert!(
                    l.args.iter().filter(|a| a.contains(odd)).count() <= 1,
                    "{l:?}"
                );
                assert!(!["sh", "bash", "cmd", "cmd.exe"].contains(&l.program.as_str()));
            }
        }
        assert_eq!(launches("windows", odd)[0], launch("wt.exe", &["-d", odd]));
    }

    #[test]
    fn only_the_open_folder_and_the_ones_inside_it() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("w");
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(d.path().join("w-other")).unwrap();
        std::fs::write(root.join("f"), "").unwrap();
        assert!(inside(&root, &root).is_ok());
        assert!(inside(&root, &root.join("src")).unwrap().ends_with("w/src"));
        for out in [
            d.path().to_path_buf(),
            d.path().join("w-other"),
            root.join("src/../.."),
            PathBuf::from("src"),
        ] {
            assert!(inside(&root, &out).is_err(), "{}", out.display());
        }
        assert!(inside(&root, &root.join("f"))
            .unwrap_err()
            .contains("not a folder"));
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(d.path().join("w-other"), root.join("link")).unwrap();
            assert!(
                inside(&root, &root.join("link")).is_err(),
                "a link that leaves it"
            );
        }
    }
}
