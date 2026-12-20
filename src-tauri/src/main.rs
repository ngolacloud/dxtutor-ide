// Prevent an extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // H1b: inside the OS sandbox the IDE's binary is the network bridge to the allowlist proxy
    if let Some(code) = tutor_agent::net_proxy::bridge_main() {
        std::process::exit(code);
    }
    // S1 #7: a repository's own `.git/config` runs no command on the git reads the IDE (and Co-Dev) do;
    // set before any thread starts, so every git this process runs inherits it
    tutor_eval::git::harden_process_env();
    // H6a: `dxtutor-ide agent -p "…"` runs the Co-Dev headless and exits (the window never opens)
    let args: Vec<String> = std::env::args().collect();
    // ADR-0010 A4: `dxtutor-ide mcp-serve --root DIR` is the MCP server an ACP agent starts for its session
    if let Some(code) = dxtutor_ide_lib::mcp_serve::from_args(&args) {
        std::process::exit(code);
    }
    if let Some(code) = dxtutor_ide_lib::headless::from_args(&args) {
        std::process::exit(code);
    }
    dxtutor_ide_lib::run()
}
