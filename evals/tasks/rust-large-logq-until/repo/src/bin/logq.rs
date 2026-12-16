use std::io::Read;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        print!("{}", logq::query::HELP);
        return ExitCode::SUCCESS;
    }
    let json = args.iter().any(|a| a == "--json");
    let rest: Vec<&str> = args
        .iter()
        .map(String::as_str)
        .filter(|a| *a != "--json")
        .collect();
    let q = match logq::parse_args(&rest) {
        Ok(q) => q,
        Err(e) => {
            eprintln!("logq: {e}");
            return ExitCode::from(2);
        }
    };
    let mut text = String::new();
    if let Err(e) = std::io::stdin().read_to_string(&mut text) {
        eprintln!("logq: {e}");
        return ExitCode::from(1);
    }
    let parsed = logq::parse::parse_log(&text);
    let out = logq::run(&q, parsed.entries, parsed.skipped);
    if json {
        print!("{}", logq::format::json_lines(&out));
    } else {
        print!("{}", logq::format::text(&q, &out));
    }
    if out.matched == 0 {
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}
