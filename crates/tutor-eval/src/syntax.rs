//! Tokens and syntax tree of a file, each with the line it is on (ADR-0018 G9a, docs/v2/UI-AUDIT.md VIZ-03): what the
//! compiler reads before it makes any code. Rust with `proc_macro2` and `syn`, in this process; Python with its own
//! `tokenize` and `ast`. The program is read, never run.
//!
//! Comments are not tokens of a Rust program (`rustc` drops them); a doc comment is, as an attribute.

use proc_macro2::{Delimiter, LineColumn, Spacing, Span, TokenStream, TokenTree};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::process::{Command, Stdio};
use syn::spanned::Spanned;
use syn::visit::{self, Visit};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Token {
    pub line: u32,
    /// `keyword`, `ident`, `lifetime`, `number`, `string`, `op`, `delim`, `doc`, `comment` or `layout`
    pub kind: String,
    pub text: String,
}

/// A node of the tree, in the order it is written; its parent is the last one before it with a smaller depth.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub line: u32,
    pub end_line: u32,
    pub depth: u32,
    pub kind: String,
    /// the name, the literal or the operator, when it has one
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct Syntax {
    pub ok: bool,
    #[serde(default)]
    pub tokens: Vec<Token>,
    #[serde(default)]
    pub nodes: Vec<Node>,
    /// the syntax error, what is missing, or that the file was cut
    #[serde(default)]
    pub notes: String,
}

/// A file with more than this shows its beginning, and says so.
pub const MAX_ROWS: usize = 60_000;
/// The longest token or name kept.
const MAX_TEXT: usize = 120;

pub fn syntax(language: &str, code: &str) -> Syntax {
    let mut s = match language {
        "rust" => rust(code),
        "python" => python(code),
        other => failed(format!("no syntax tree for {other}")),
    };
    if s.tokens.len() > MAX_ROWS || s.nodes.len() > MAX_ROWS {
        s.tokens.truncate(MAX_ROWS);
        s.nodes.truncate(MAX_ROWS);
        s.notes = format!("The file is long: only the first {MAX_ROWS} tokens and nodes.");
    }
    s
}

fn failed(notes: String) -> Syntax {
    Syntax {
        notes,
        ..Default::default()
    }
}

fn short(s: &str) -> String {
    if s.chars().count() <= MAX_TEXT {
        return s.into();
    }
    s.chars().take(MAX_TEXT).chain(['…']).collect()
}

// ───── Rust ─────

const KEYWORDS: &[&str] = &[
    "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum", "extern",
    "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod", "move", "mut", "pub",
    "ref", "return", "self", "Self", "static", "struct", "super", "trait", "true", "type",
    "unsafe", "use", "where", "while",
];
/// The operators of more than one character, the longest first.
const OPS: &[&str] = &[
    "<<=", ">>=", "...", "..=", "::", "->", "=>", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=",
    "*=", "/=", "%=", "^=", "&=", "|=", "<<", ">>", "..",
];

fn rust(code: &str) -> Syntax {
    let file = match syn::parse_file(code) {
        Ok(f) => f,
        Err(e) => {
            let at = e.span().start();
            return failed(format!("{e} (line {}, column {})", at.line, at.column + 1));
        }
    };
    // a `#!` first line is not Rust: blank, so the lines stay the same
    let body = match &file.shebang {
        Some(s) => code.replacen(s.as_str(), "", 1),
        None => code.to_string(),
    };
    let lines: Vec<&str> = body.lines().collect();
    let mut tokens = vec![];
    if let Ok(ts) = body.parse::<TokenStream>() {
        lex(ts, &lines, &mut tokens);
    }
    let mut w = Walk::default();
    w.visit_file(&file);
    Syntax {
        ok: true,
        tokens,
        nodes: w.nodes,
        notes: String::new(),
    }
}

fn char_at(lines: &[&str], at: LineColumn) -> Option<char> {
    lines.get(at.line.checked_sub(1)?)?.chars().nth(at.column)
}

fn lex(ts: TokenStream, lines: &[&str], out: &mut Vec<Token>) {
    let push = |span: Span, kind: &str, text: &str, out: &mut Vec<Token>| {
        out.push(Token {
            line: span.start().line as u32,
            kind: kind.into(),
            text: short(text),
        });
    };
    let tts: Vec<TokenTree> = ts.into_iter().collect();
    let mut i = 0;
    while i < tts.len() {
        match &tts[i] {
            TokenTree::Group(g) => {
                let (open, close) = match g.delimiter() {
                    Delimiter::Parenthesis => ("(", ")"),
                    Delimiter::Brace => ("{", "}"),
                    Delimiter::Bracket => ("[", "]"),
                    Delimiter::None => ("", ""),
                };
                if !open.is_empty() {
                    push(g.span_open(), "delim", open, out);
                }
                lex(g.stream(), lines, out);
                if !close.is_empty() {
                    push(g.span_close(), "delim", close, out);
                }
            }
            TokenTree::Ident(id) => {
                let s = id.to_string();
                let kind = if KEYWORDS.contains(&s.as_str()) {
                    "keyword"
                } else {
                    "ident"
                };
                push(id.span(), kind, &s, out);
            }
            TokenTree::Literal(l) => {
                let s = l.to_string();
                let kind = if s.starts_with(|c: char| c.is_ascii_digit()) {
                    "number"
                } else {
                    "string"
                };
                push(l.span(), kind, &s, out);
            }
            TokenTree::Punct(p) if p.as_char() == '\'' => {
                if let Some(TokenTree::Ident(id)) = tts.get(i + 1) {
                    push(p.span(), "lifetime", &format!("'{id}"), out);
                    i += 1;
                }
            }
            // `/// text` comes as `#[doc = "text"]`, with the comment's place: one token, as written
            TokenTree::Punct(p)
                if p.as_char() == '#' && char_at(lines, p.span().start()) == Some('/') =>
            {
                let at = p.span().start();
                let text: String = lines[at.line - 1].chars().skip(at.column).collect();
                push(p.span(), "doc", text.trim_end(), out);
                while i + 1 < tts.len() && tts[i + 1].span().start() == at {
                    i += 1;
                }
            }
            TokenTree::Punct(_) => {
                let run: String = tts[i..]
                    .iter()
                    .scan(true, |joined, t| match t {
                        TokenTree::Punct(p) if *joined => {
                            *joined = p.spacing() == Spacing::Joint;
                            Some(p.as_char())
                        }
                        _ => None,
                    })
                    .take(3)
                    .collect();
                let op = OPS.iter().find(|o| run.starts_with(**o)).copied();
                let op = op.unwrap_or(&run[..1]);
                push(tts[i].span(), "op", op, out);
                i += op.len() - 1;
            }
        }
        i += 1;
    }
}

#[derive(Default)]
struct Walk {
    nodes: Vec<Node>,
    depth: u32,
}

impl Walk {
    fn node(&mut self, span: Span, kind: &str, name: String, inside: impl FnOnce(&mut Self)) {
        self.nodes.push(Node {
            line: span.start().line as u32,
            end_line: span.end().line as u32,
            depth: self.depth,
            kind: kind.into(),
            name: short(&name),
        });
        self.depth += 1;
        inside(self);
        self.depth -= 1;
    }
}

fn path(p: &syn::Path) -> String {
    p.segments
        .iter()
        .map(|s| s.ident.to_string())
        .collect::<Vec<_>>()
        .join("::")
}

fn op(o: &impl quote::ToTokens) -> String {
    o.to_token_stream().to_string().replace(' ', "")
}

impl<'a> Visit<'a> for Walk {
    fn visit_item(&mut self, i: &'a syn::Item) {
        use syn::Item as I;
        let (kind, name) = match i {
            I::Const(x) => ("Const", x.ident.to_string()),
            I::Enum(x) => ("Enum", x.ident.to_string()),
            I::ExternCrate(x) => ("ExternCrate", x.ident.to_string()),
            I::Fn(x) => ("Fn", x.sig.ident.to_string()),
            I::ForeignMod(_) => ("ForeignMod", String::new()),
            I::Impl(_) => ("Impl", String::new()),
            I::Macro(x) => ("Macro", path(&x.mac.path)),
            I::Mod(x) => ("Mod", x.ident.to_string()),
            I::Static(x) => ("Static", x.ident.to_string()),
            I::Struct(x) => ("Struct", x.ident.to_string()),
            I::Trait(x) => ("Trait", x.ident.to_string()),
            I::Type(x) => ("TypeAlias", x.ident.to_string()),
            I::Union(x) => ("Union", x.ident.to_string()),
            I::Use(x) => ("Use", op(&x.tree)),
            _ => ("Item", String::new()),
        };
        self.node(i.span(), kind, name, |w| visit::visit_item(w, i));
    }
    fn visit_impl_item(&mut self, i: &'a syn::ImplItem) {
        let (kind, name) = match i {
            syn::ImplItem::Fn(x) => ("Method", x.sig.ident.to_string()),
            syn::ImplItem::Const(x) => ("Const", x.ident.to_string()),
            syn::ImplItem::Type(x) => ("TypeAlias", x.ident.to_string()),
            _ => ("ImplItem", String::new()),
        };
        self.node(i.span(), kind, name, |w| visit::visit_impl_item(w, i));
    }
    fn visit_trait_item(&mut self, i: &'a syn::TraitItem) {
        let (kind, name) = match i {
            syn::TraitItem::Fn(x) => ("Method", x.sig.ident.to_string()),
            syn::TraitItem::Const(x) => ("Const", x.ident.to_string()),
            syn::TraitItem::Type(x) => ("TypeAlias", x.ident.to_string()),
            _ => ("TraitItem", String::new()),
        };
        self.node(i.span(), kind, name, |w| visit::visit_trait_item(w, i));
    }
    fn visit_fn_arg(&mut self, a: &'a syn::FnArg) {
        self.node(a.span(), "Param", String::new(), |w| {
            visit::visit_fn_arg(w, a)
        });
    }
    fn visit_field(&mut self, f: &'a syn::Field) {
        let name = f.ident.as_ref().map(|i| i.to_string()).unwrap_or_default();
        self.node(f.span(), "Field", name, |w| visit::visit_field(w, f));
    }
    fn visit_variant(&mut self, v: &'a syn::Variant) {
        self.node(v.span(), "Variant", v.ident.to_string(), |w| {
            visit::visit_variant(w, v)
        });
    }
    fn visit_local(&mut self, l: &'a syn::Local) {
        self.node(l.span(), "Let", String::new(), |w| visit::visit_local(w, l));
    }
    fn visit_stmt_macro(&mut self, m: &'a syn::StmtMacro) {
        self.node(m.span(), "MacroCall", path(&m.mac.path), |w| {
            visit::visit_stmt_macro(w, m)
        });
    }
    fn visit_arm(&mut self, a: &'a syn::Arm) {
        self.node(a.span(), "Arm", String::new(), |w| visit::visit_arm(w, a));
    }
    fn visit_pat(&mut self, p: &'a syn::Pat) {
        let (kind, name) = match p {
            syn::Pat::Ident(x) => ("PatIdent", x.ident.to_string()),
            syn::Pat::Wild(_) => ("PatWild", "_".into()),
            syn::Pat::Tuple(_) => ("PatTuple", String::new()),
            syn::Pat::TupleStruct(x) => ("PatTupleStruct", path(&x.path)),
            syn::Pat::Struct(x) => ("PatStruct", path(&x.path)),
            syn::Pat::Path(x) => ("PatPath", path(&x.path)),
            syn::Pat::Lit(x) => ("PatLit", op(x)),
            syn::Pat::Or(_) => ("PatOr", String::new()),
            syn::Pat::Reference(_) => ("PatReference", String::new()),
            // the pattern of `x: T` is the one inside
            syn::Pat::Type(_) => return visit::visit_pat(self, p),
            _ => ("Pat", String::new()),
        };
        self.node(p.span(), kind, name, |w| visit::visit_pat(w, p));
    }
    fn visit_type(&mut self, t: &'a syn::Type) {
        self.node(t.span(), "Type", op(t), |_| ());
    }
    fn visit_expr(&mut self, e: &'a syn::Expr) {
        use syn::Expr as E;
        let (kind, name) = match e {
            E::Array(_) => ("Array", String::new()),
            E::Assign(_) => ("Assign", "=".into()),
            E::Async(_) => ("Async", String::new()),
            E::Await(_) => ("Await", String::new()),
            E::Binary(x) => ("Binary", op(&x.op)),
            E::Block(_) => ("Block", String::new()),
            E::Break(_) => ("Break", String::new()),
            E::Call(_) => ("Call", String::new()),
            E::Cast(_) => ("Cast", "as".into()),
            E::Closure(_) => ("Closure", String::new()),
            E::Continue(_) => ("Continue", String::new()),
            E::Field(x) => ("FieldAccess", op(&x.member)),
            E::ForLoop(_) => ("ForLoop", String::new()),
            E::If(_) => ("If", String::new()),
            E::Index(_) => ("Index", String::new()),
            E::Let(_) => ("LetCondition", String::new()),
            E::Lit(x) => ("Lit", op(&x.lit)),
            E::Loop(_) => ("Loop", String::new()),
            E::Macro(x) => ("MacroCall", path(&x.mac.path)),
            E::Match(_) => ("Match", String::new()),
            E::MethodCall(x) => ("MethodCall", x.method.to_string()),
            E::Paren(_) => ("Paren", String::new()),
            E::Path(x) => ("Path", path(&x.path)),
            E::Range(_) => ("Range", String::new()),
            E::Reference(x) => (
                "Reference",
                if x.mutability.is_some() { "&mut" } else { "&" }.into(),
            ),
            E::Repeat(_) => ("Repeat", String::new()),
            E::Return(_) => ("Return", String::new()),
            E::Struct(x) => ("StructLiteral", path(&x.path)),
            E::Try(_) => ("Try", "?".into()),
            E::Tuple(_) => ("Tuple", String::new()),
            E::Unary(x) => ("Unary", op(&x.op)),
            E::Unsafe(_) => ("Unsafe", String::new()),
            E::While(_) => ("While", String::new()),
            _ => ("Expr", String::new()),
        };
        self.node(e.span(), kind, name, |w| visit::visit_expr(w, e));
    }
}

// ───── Python ─────

const AST_SCRIPT: &str = r#"
import ast, io, json, keyword, sys, tokenize as tk
src = sys.stdin.buffer.read().decode("utf-8")
try:
    tree = ast.parse(src, "main.py")
except (SyntaxError, ValueError) as e:
    print(json.dumps({"ok": False, "notes": f"{type(e).__name__}: {getattr(e, 'msg', e)} (line {getattr(e, 'lineno', '?')})"})); sys.exit(0)
tokens = []
for t in tk.generate_tokens(io.StringIO(src).readline):
    n = tk.tok_name[t.type]
    if n in ("NL", "ENDMARKER", "ENCODING"):
        continue
    if n in ("NEWLINE", "INDENT", "DEDENT"):
        k, s = "layout", n
    elif n == "NAME":
        k, s = ("keyword" if keyword.iskeyword(t.string) else "ident"), t.string
    elif n == "OP":
        k, s = ("delim" if t.string in "()[]{}" else "op"), t.string
    else:
        k, s = {"NUMBER": "number", "COMMENT": "comment"}.get(n, "string"), t.string
    tokens.append({"line": t.start[0], "kind": k, "text": s if len(s) <= 120 else s[:120] + "…"})
OPS = {"Add": "+", "Sub": "-", "Mult": "*", "Div": "/", "FloorDiv": "//", "Mod": "%", "Pow": "**", "MatMult": "@", "LShift": "<<", "RShift": ">>",
       "BitOr": "|", "BitAnd": "&", "BitXor": "^", "And": "and", "Or": "or", "Not": "not", "USub": "-", "UAdd": "+", "Invert": "~"}
nodes = []
stack = [(c, 0) for c in reversed(list(ast.iter_child_nodes(tree)))]
while stack:
    n, d = stack.pop()
    line = getattr(n, "lineno", None)
    if line:
        name = next((v for v in (getattr(n, a, None) for a in ("name", "id", "attr", "arg", "module")) if isinstance(v, str)), "")
        if isinstance(n, ast.Constant):
            name = repr(n.value)
        elif not name and isinstance(getattr(n, "op", None), ast.AST):
            name = OPS.get(type(n.op).__name__, "")
        nodes.append({"line": line, "endLine": getattr(n, "end_lineno", None) or line, "depth": d, "kind": type(n).__name__, "name": name if len(name) <= 120 else name[:120] + "…"})
    stack.extend((c, d + 1 if line else d) for c in reversed(list(ast.iter_child_nodes(n))))
print(json.dumps({"ok": True, "tokens": tokens, "nodes": nodes}))
"#;

fn python(code: &str) -> Syntax {
    let child = Command::new("python3")
        .args(["-I", "-X", "utf8", "-c", AST_SCRIPT])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = match child {
        Ok(c) => c,
        Err(_) => return failed("python3 is not installed.".into()),
    };
    if let Some(mut i) = child.stdin.take() {
        let _ = i.write_all(code.as_bytes());
    }
    match child.wait_with_output() {
        Err(e) => failed(e.to_string()),
        Ok(o) => serde_json::from_slice(&o.stdout)
            .unwrap_or_else(|_| failed(String::from_utf8_lossy(&o.stderr).trim().to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(s: &Syntax, line: u32) -> Vec<(&str, &str)> {
        s.tokens
            .iter()
            .filter(|t| t.line == line)
            .map(|t| (t.kind.as_str(), t.text.as_str()))
            .collect()
    }
    fn at(s: &Syntax, line: u32) -> Vec<(u32, &str, &str)> {
        s.nodes
            .iter()
            .filter(|n| n.line == line)
            .map(|n| (n.depth, n.kind.as_str(), n.name.as_str()))
            .collect()
    }

    const RS: &str = "/// Adds «ã».\nfn add<'a>(a: &'a u64, b: u64) -> u64 {\n    // dropped\n    let c = a ^ -b; let v: Vec<Vec<u8>> = x::y(0..=9);\n    c >> 1\n}\n";

    #[test]
    fn the_tokens_of_a_rust_line_are_the_compilers() {
        let s = syntax("rust", RS);
        assert!(s.ok, "{}", s.notes);
        assert_eq!(texts(&s, 1), [("doc", "/// Adds «ã».")]);
        let l2 = texts(&s, 2);
        assert_eq!(l2[..3], [("keyword", "fn"), ("ident", "add"), ("op", "<")]);
        assert!(l2.contains(&("lifetime", "'a")) && l2.contains(&("op", "->")));
        assert_eq!(l2.last(), Some(&("delim", "{")));
        assert_eq!(texts(&s, 3), []); // a comment is not a token
        let l4: Vec<&str> = texts(&s, 4).iter().map(|t| t.1).collect();
        // `^ -b` are two operators; `::` and `..=` are one each
        assert_eq!(l4[..7], ["let", "c", "=", "a", "^", "-", "b"]);
        assert!(l4.contains(&"::") && l4.contains(&"..="), "{l4:?}");
        assert!(texts(&s, 5).contains(&("op", ">>")));
        assert_eq!(texts(&s, 6), [("delim", "}")]);
    }

    #[test]
    fn the_tree_of_a_rust_file_has_the_line_and_the_depth_of_each_node() {
        let s = syntax("rust", RS);
        let f = &s.nodes[0];
        assert_eq!(
            (f.kind.as_str(), f.name.as_str(), f.depth, f.end_line),
            ("Fn", "add", 0, 6)
        );
        assert_eq!(
            at(&s, 5),
            [(1, "Binary", ">>"), (2, "Path", "c"), (2, "Lit", "1")]
        );
        let l4 = at(&s, 4);
        assert_eq!(
            l4[..5],
            [
                (1, "Let", ""),
                (2, "PatIdent", "c"),
                (2, "Binary", "^"),
                (3, "Path", "a"),
                (3, "Unary", "-")
            ]
        );
        assert!(
            l4.contains(&(2, "Type", "Vec<Vec<u8>>")) && l4.contains(&(2, "Call", "")),
            "{l4:?}"
        );
    }

    #[test]
    fn a_shebang_and_a_syntax_error_keep_their_lines() {
        let s = syntax("rust", "#!/usr/bin/env run\nfn main() {}\n");
        assert_eq!(texts(&s, 2)[0], ("keyword", "fn"));
        assert_eq!(s.nodes[0].line, 2);
        let bad = syntax("rust", "fn main() {\n    let = 1;\n}\n");
        assert!(!bad.ok && bad.notes.contains("line 2"), "{}", bad.notes);
        assert!(!syntax("cobol", "").ok);
    }

    #[test]
    fn a_long_file_is_cut_and_says_so() {
        let s = syntax("rust", &"const A: u8 = 1;\n".repeat(MAX_ROWS / 7 + 10));
        assert_eq!(s.tokens.len(), MAX_ROWS);
        assert!(s.ok && s.notes.contains("long"));
        assert_eq!(short(&"é".repeat(200)).chars().count(), MAX_TEXT + 1);
    }

    #[test]
    fn real_python_tokens_and_tree() {
        let s = syntax(
            "python",
            "def add(a, b):  # sum\n    return a + b\n\nprint(add(1, 'ã'))\n",
        );
        if s.notes.contains("not installed") {
            eprintln!("skipped: no python3");
            return;
        }
        assert!(s.ok, "{}", s.notes);
        assert_eq!(texts(&s, 1)[..2], [("keyword", "def"), ("ident", "add")]);
        assert!(texts(&s, 1).contains(&("comment", "# sum")));
        assert_eq!(texts(&s, 2)[0], ("layout", "INDENT"));
        assert_eq!(
            at(&s, 2),
            [
                (1, "Return", ""),
                (2, "BinOp", "+"),
                (3, "Name", "a"),
                (3, "Name", "b")
            ]
        );
        assert_eq!(at(&s, 1)[0], (0, "FunctionDef", "add"));
        assert!(
            at(&s, 4).contains(&(3, "Constant", "'ã'")),
            "{:?}",
            at(&s, 4)
        );
        let bad = syntax("python", "def x(:\n");
        assert!(!bad.ok && bad.notes.contains("SyntaxError") && bad.notes.contains("line 1"));
    }
}
