//! `dx-secret-check` — a verificação dos segredos dentro do cluster (ADR-0015 O6, K03).
//!
//! ```text
//! dx-secret-check [--dir DIR] SECRET[/KEY]...   # uma linha de JSON no stdout
//! dx-secret-check --protocol | --version
//! ```
//!
//! Saída 0: tudo certo. 1: algo falta, está vazio ou não resolve (o relatório diz o quê). 2: argumentos errados.

use std::path::PathBuf;

use tutor_secret_check::{check, resolves, Ask, DEFAULT_DIR, PROTOCOL};

const USAGE: &str = "usage: dx-secret-check [--dir DIR] SECRET[/KEY]...\n       dx-secret-check --protocol | --version";

fn main() {
    std::process::exit(run());
}

fn usage(why: &str) -> i32 {
    eprintln!("{why}\n{USAGE}");
    2
}

fn run() -> i32 {
    let mut dir = PathBuf::from(DEFAULT_DIR);
    let mut asks: Vec<Ask> = vec![];
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--protocol" => {
                println!("{PROTOCOL}");
                return 0;
            }
            "--version" => {
                println!("dx-secret-check {}", env!("CARGO_PKG_VERSION"));
                return 0;
            }
            "-h" | "--help" => {
                println!("{USAGE}");
                return 0;
            }
            "--dir" => match args.next() {
                Some(d) => dir = PathBuf::from(d),
                None => return usage("--dir needs a folder"),
            },
            x => match Ask::parse(x) {
                Some(ask) => asks.push(ask),
                // not echoed: it could be a value pasted by mistake, and this goes to the cluster's logs
                None => return usage("an argument is not SECRET or SECRET/KEY"),
            },
        }
    }
    if asks.is_empty() {
        return usage("say which secrets to check");
    }
    let report = check(&dir, &asks, &resolves);
    println!("{}", serde_json::to_string(&report).expect("plain data"));
    i32::from(!report.ok)
}
