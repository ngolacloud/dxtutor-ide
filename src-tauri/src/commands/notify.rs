//! The system notification of the «Needs you» inbox (UI phase 6): when the window is in the background and something
//! starts waiting on the person — a Co-Dev approval, hunks to review, a worktree that failed, an autonomy that stopped
//! — the UI asks for ONE notification. The program is fixed here, never a line from the UI: `notify-send` on Linux
//! and the BSDs, `osascript` with the text as arguments (never inside the script) on macOS; elsewhere nothing is
//! shown and the call says so (`false`). The text goes through the redaction first (the titles are the person's
//! requests and issue keys) and is cut short.

/// The longest title and body a notification carries (characters).
const TITLE_MAX: usize = 80;
const BODY_MAX: usize = 300;

/// Cut to `max` characters (with «…»), at most 4 lines, and without a leading `-` — never read as an option.
fn clean(s: &str, max: usize) -> String {
    let lines: Vec<&str> = s
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(4)
        .collect();
    let joined = lines.join("\n");
    let joined = joined.trim_start_matches(|c: char| c == '-' || c.is_whitespace());
    if joined.chars().count() <= max {
        return joined.to_string();
    }
    let mut out: String = joined.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

/// The program and its arguments for this OS, or `None` where the IDE shows no notification.
pub fn command_for(os: &str, title: &str, body: &str) -> Option<(&'static str, Vec<String>)> {
    let title = format!("dxtutor · {}", clean(title, TITLE_MAX));
    let body = clean(body, BODY_MAX);
    match os {
        "linux" | "freebsd" | "openbsd" | "netbsd" | "dragonfly" => Some((
            "notify-send",
            vec!["--app-name=dxtutor".into(), "--".into(), title, body],
        )),
        "macos" => Some((
            "osascript",
            vec![
                "-e".into(),
                "on run argv".into(),
                "-e".into(),
                "display notification (item 2 of argv) with title (item 1 of argv)".into(),
                "-e".into(),
                "end run".into(),
                title,
                body,
            ],
        )),
        _ => None,
    }
}

/// Shows one, best effort: whether the OS program ran and succeeded.
pub fn show(title: &str, body: &str) -> bool {
    let r = tutor_protect::redact::current();
    let Some((program, args)) = command_for(std::env::consts::OS, &r.mask(title), &r.mask(body))
    else {
        return false;
    };
    std::process::Command::new(program)
        .args(&args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

/// Show a system notification. `true` when the OS program ran and succeeded; `false` where there is none (Windows,
/// `notify-send` not installed) — the inbox in the status bar is still there.
#[tauri::command]
pub async fn notify_desktop(title: String, body: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || show(&title, &body))
        .await
        .map_err(|e| format!("notification task failed: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linux_passes_the_text_after_the_end_of_options() {
        let (p, a) =
            command_for("linux", "-rf Co-Dev · DX-1", "--help\nNeeds your decision").unwrap();
        assert_eq!(p, "notify-send");
        assert_eq!(a[0], "--app-name=dxtutor");
        assert_eq!(a[1], "--");
        assert_eq!(a[2], "dxtutor · rf Co-Dev · DX-1");
        assert_eq!(a[3], "help\nNeeds your decision");
    }

    #[test]
    fn macos_keeps_the_text_out_of_the_script() {
        let (p, a) = command_for("macos", "a\" & do shell script \"x", "b").unwrap();
        assert_eq!(p, "osascript");
        // the script lines are fixed; the text only arrives as run arguments
        assert!(a[..6].iter().all(|s| !s.contains("do shell script")));
        assert_eq!(a[6], "dxtutor · a\" & do shell script \"x");
        assert_eq!(a[7], "b");
    }

    #[test]
    fn other_systems_show_nothing() {
        assert!(command_for("windows", "t", "b").is_none());
    }

    #[test]
    fn long_text_is_cut_and_only_four_lines_are_kept() {
        let (_, a) = command_for("linux", &"x".repeat(200), "1\n2\n\n3\n4\n5\n6").unwrap();
        assert_eq!(
            a[2].chars().count(),
            "dxtutor · ".chars().count() + TITLE_MAX
        );
        assert!(a[2].ends_with('…'));
        assert_eq!(a[3], "1\n2\n3\n4");
    }
}
