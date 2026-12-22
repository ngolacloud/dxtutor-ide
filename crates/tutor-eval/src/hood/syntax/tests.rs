use super::*;

fn on(s: &Syntax, line: u32) -> Vec<(&str, &str)> {
    s.tokens
        .iter()
        .filter(|t| t.line == line)
        .map(|t| (t.kind.as_str(), t.text.as_str()))
        .collect()
}

fn tree(s: &Syntax, line: u32) -> Vec<String> {
    s.nodes
        .iter()
        .filter(|n| n.line == line)
        .map(|n| format!("{}{} {}", " ".repeat(n.depth as usize), n.kind, n.name))
        .map(|l| l.trim_end().to_string())
        .collect()
}

#[test]
fn rust_tokens_by_line_with_whole_operators() {
    let s = syntax(
        "rust",
        "fn f<'a>(x: &'a mut u32) -> u32 {\n    *x <<= 1; x..=9\n}\n",
    );
    let first = on(&s, 1);
    assert_eq!(first[0], ("keyword", "fn"));
    assert_eq!(first[1], ("name", "f"));
    assert!(first.contains(&("lifetime", "'a")), "{first:?}");
    assert!(first.contains(&("keyword", "mut")));
    assert!(first.contains(&("operator", "->")));
    assert_eq!(first.last(), Some(&("delimiter", "{")));
    let second = on(&s, 2);
    assert_eq!(second[0], ("operator", "*"));
    assert_eq!(second[2], ("operator", "<<="));
    assert!(second.contains(&("operator", "..=")), "{second:?}");
    assert_eq!(on(&s, 3), vec![("delimiter", "}")]);
}

#[test]
fn rust_operators_are_never_glued_across_what_is_not_one() {
    // `>>` closing two generics is one operator to the lexer; `&*` and `=-` are two
    let s = syntax(
        "rust",
        "fn main() {\n    let a: Vec<Vec<u8>> = vec![];\n    let b = &*a;\n    let c =-1;\n}\n",
    );
    assert!(on(&s, 2).contains(&("operator", ">>")));
    let third = on(&s, 3);
    assert!(third.contains(&("operator", "&")) && third.contains(&("operator", "*")));
    let fourth = on(&s, 4);
    assert!(fourth.contains(&("operator", "=")) && fourth.contains(&("operator", "-")));
}

#[test]
fn a_doc_comment_is_shown_as_written_and_a_plain_one_is_no_token() {
    let s = syntax("rust", "//! top\n/// adds\n// plain\nfn add() {}\n");
    assert_eq!(on(&s, 1), vec![("comment", "//! top")]);
    assert_eq!(on(&s, 2), vec![("comment", "/// adds")]);
    assert!(on(&s, 3).is_empty());
    assert_eq!(on(&s, 4)[0], ("keyword", "fn"));
}

#[test]
fn rust_tree_in_reading_order_with_depth() {
    let s = syntax(
        "rust",
        "fn sum(n: u64) -> u64 {\n    let mut s = 0;\n    for i in 0..n {\n        s += i;\n    }\n    s\n}\n",
    );
    assert!(s.ok, "{}", s.notes);
    assert_eq!(tree(&s, 1)[0], "ItemFn sum");
    assert_eq!(tree(&s, 2), vec![" Local", "  PatIdent s", "  ExprLit 0"]);
    assert_eq!(
        tree(&s, 3),
        vec![
            " ExprForLoop",
            "  PatIdent i",
            "  ExprRange",
            "   ExprLit 0",
            "   ExprPath n"
        ]
    );
    assert_eq!(
        tree(&s, 4),
        vec!["  ExprBinary +=", "   ExprPath s", "   ExprPath i"]
    );
    let f = s.nodes.iter().find(|n| n.kind == "ExprForLoop").unwrap();
    assert_eq!((f.line, f.end_line), (3, 5));
}

#[test]
fn rust_that_does_not_parse_keeps_its_tokens_and_says_where() {
    let s = syntax("rust", "fn main() {\n    let = 3;\n}\n");
    assert!(!s.ok);
    assert!(s.nodes.is_empty());
    assert_eq!(on(&s, 2)[0], ("keyword", "let"));
    assert!(s.notes.starts_with("line 2:"), "{}", s.notes);
    // an unclosed string: not even the tokens
    let s = syntax("rust", "fn main() {\n    \"open\n}\n");
    assert!(
        !s.ok && s.tokens.is_empty() && s.notes.starts_with("line "),
        "{}",
        s.notes
    );
}

#[test]
fn a_long_file_and_a_long_literal_are_cut_and_said() {
    let code = format!("const A: &str = \"{}\";\n", "é".repeat(500));
    let s = syntax("rust", &code);
    let lit = s.tokens.iter().find(|t| t.kind == "literal").unwrap();
    assert_eq!(lit.text.chars().count(), MAX_TEXT + 1);
    assert!(!s.cut);
    let many = "const X: u8 = 1;\n".repeat(MAX_ITEMS / 5);
    let s = syntax("rust", &many);
    assert!(s.cut);
    assert_eq!(s.tokens.len(), MAX_ITEMS);
}

#[test]
fn an_unknown_language_says_so() {
    let s = syntax("cobol", "x");
    assert!(!s.ok && s.notes.contains("cobol"));
}

#[test]
fn python_tokens_and_tree_by_line() {
    let s = syntax(
        "python",
        "def add(a, b):\n    # soma\n    return a + b\n\nprint(add(1, 'é'))\n",
    );
    if s.notes.contains("not installed") {
        return;
    }
    assert!(s.ok, "{}", s.notes);
    assert_eq!(on(&s, 1)[0], ("keyword", "def"));
    assert!(on(&s, 2).contains(&("comment", "# soma")));
    assert!(on(&s, 3).contains(&("operator", "+")));
    assert!(on(&s, 5).contains(&("literal", "'é'")));
    assert_eq!(
        tree(&s, 3),
        vec![" Return", "  BinOp Add", "   Name a", "   Name b"]
    );
    assert_eq!(tree(&s, 1)[0], "FunctionDef add");
}

#[test]
fn python_that_does_not_parse_says_where_and_nothing_is_run() {
    let mark = std::env::temp_dir().join(format!("dxt-syntax-{}", std::process::id()));
    let s = syntax(
        "python",
        &format!("open({:?}, 'w').write('x')\n", mark.display().to_string()),
    );
    if s.notes.contains("not installed") {
        return;
    }
    assert!(s.ok);
    assert!(!mark.exists(), "the file was run");
    let s = syntax("python", "x = 1\ndef (:\n");
    assert!(!s.ok);
    assert!(s.notes.starts_with("line 2:"), "{}", s.notes);
    assert!(on(&s, 1).contains(&("name", "x")));
}
