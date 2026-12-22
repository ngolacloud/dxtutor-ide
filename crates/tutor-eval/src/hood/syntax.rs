//! What the compiler reads before it generates anything (G9, VIZ-03): the tokens of each source line and the syntax
//! tree over them.
//!
//! - **Rust:** `proc-macro2` (the tokens) and `syn` (the tree) — the program is only read, never built.
//! - **Python:** the interpreter's own `tokenize` and `ast` (`python3 -I`) — the file is parsed, never run.
//!
//! The tree comes flat, in reading order, each node with its depth: the page finds what is on a line and what
//! encloses it. A file that does not parse still gives the tokens that were read, and says where it stopped.

use std::io::Write;
use std::process::{Command, Stdio};

use proc_macro2::{Delimiter, Spacing, Span, TokenStream, TokenTree};
use serde::{Deserialize, Serialize};
use syn::spanned::Spanned;
use syn::visit::{self, Visit};

/// The most tokens and the most nodes an answer carries; past it `cut` says so.
pub const MAX_ITEMS: usize = 20_000;
/// The longest text of one token or name (a long string literal is cut).
const MAX_TEXT: usize = 120;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Token {
    pub line: u32,
    pub end_line: u32,
    /// `keyword` | `name` | `literal` | `operator` | `delimiter` | `lifetime` | `comment` | `layout`
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub line: u32,
    pub end_line: u32,
    pub depth: u32,
    /// the parser's own name for it (`ExprForLoop`, `BinOp`)
    pub kind: String,
    /// the name or value it carries, when it has one
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Syntax {
    /// the whole file parsed
    pub ok: bool,
    pub tokens: Vec<Token>,
    pub nodes: Vec<Node>,
    pub cut: bool,
    /// the parser's error, or what is missing
    pub notes: String,
}

/// The tokens and the tree of `code`, in `language` (`rust` or `python`).
pub fn syntax(language: &str, code: &str) -> Syntax {
    let mut s = match language {
        "rust" => rust(code),
        "python" => python(code),
        other => Syntax {
            notes: format!("no parser for {other}"),
            ..Default::default()
        },
    };
    s.cut |= s.tokens.len() > MAX_ITEMS || s.nodes.len() > MAX_ITEMS;
    s.tokens.truncate(MAX_ITEMS);
    s.nodes.truncate(MAX_ITEMS);
    s
}

fn short(text: &str) -> String {
    match text.char_indices().nth(MAX_TEXT) {
        Some((i, _)) => format!("{}…", &text[..i]),
        None => text.to_string(),
    }
}

// ───── Rust ─────

fn rust(code: &str) -> Syntax {
    let stream: TokenStream = match code.parse() {
        Ok(t) => t,
        Err(e) => {
            let e: proc_macro2::LexError = e;
            return Syntax {
                notes: format!("line {}: {e}", e.span().start().line),
                ..Default::default()
            };
        }
    };
    let mut tokens = vec![];
    rust_tokens(stream, &mut tokens);
    match syn::parse_file(code) {
        Ok(file) => {
            let mut w = Walk::default();
            w.visit_file(&file);
            Syntax {
                ok: true,
                tokens,
                nodes: w.nodes,
                ..Default::default()
            }
        }
        Err(e) => Syntax {
            tokens,
            notes: format!("line {}: {e}", e.span().start().line),
            ..Default::default()
        },
    }
}

const OPERATORS: [&str; 24] = [
    "<<=", ">>=", "...", "..=", "::", "->", "=>", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=",
    "*=", "/=", "%=", "^=", "&=", "|=", "<<", ">>", "..",
];

fn token(kind: &str, text: &str, from: Span, to: Span) -> Token {
    Token {
        line: from.start().line as u32,
        end_line: to.end().line as u32,
        kind: kind.into(),
        text: short(text),
    }
}

fn rust_tokens(stream: TokenStream, out: &mut Vec<Token>) {
    let all: Vec<TokenTree> = stream.into_iter().collect();
    let mut i = 0;
    while i < all.len() {
        match &all[i] {
            TokenTree::Ident(id) => {
                let text = id.to_string();
                // `syn` refuses a keyword as an identifier: the list is the parser's, not a copy of it
                let word = syn::parse_str::<syn::Ident>(&text).is_err() && text != "_";
                let kind = if word { "keyword" } else { "name" };
                out.push(token(kind, &text, id.span(), id.span()));
            }
            TokenTree::Literal(l) => {
                out.push(token("literal", &l.to_string(), l.span(), l.span()));
            }
            TokenTree::Group(g) => {
                let (open, close) = match g.delimiter() {
                    Delimiter::Parenthesis => ("(", ")"),
                    Delimiter::Brace => ("{", "}"),
                    Delimiter::Bracket => ("[", "]"),
                    Delimiter::None => ("", ""),
                };
                if !open.is_empty() {
                    out.push(token("delimiter", open, g.span_open(), g.span_open()));
                }
                rust_tokens(g.stream(), out);
                if !close.is_empty() {
                    out.push(token("delimiter", close, g.span_close(), g.span_close()));
                }
            }
            TokenTree::Punct(p) => {
                // a doc comment reaches the parser as `#[doc = "…"]`: shown as it was written
                let written = p.span().source_text().unwrap_or_default();
                if p.as_char() == '#' && written.starts_with('/') {
                    out.push(token("comment", &written, p.span(), p.span()));
                    // the `!` of an inner one (`//!`) and the `[doc = …]` have the same place
                    i += 1;
                    while i < all.len() && all[i].span().start() == p.span().start() {
                        i += 1;
                    }
                    continue;
                }
                if p.as_char() == '\'' {
                    if let Some(TokenTree::Ident(id)) = all.get(i + 1) {
                        out.push(token("lifetime", &format!("'{id}"), p.span(), id.span()));
                        i += 2;
                        continue;
                    }
                }
                // the characters glued to this one, then the longest operator they start with
                let mut run = String::from(p.as_char());
                let mut k = i;
                while run.len() < 3 {
                    match (&all[k], all.get(k + 1)) {
                        (TokenTree::Punct(a), Some(TokenTree::Punct(b)))
                            if a.spacing() == Spacing::Joint && b.as_char() != '\'' =>
                        {
                            run.push(b.as_char());
                            k += 1;
                        }
                        _ => break,
                    }
                }
                let op = OPERATORS
                    .iter()
                    .find(|o| run.starts_with(**o))
                    .map_or(&run[..1], |o| *o);
                let last = i + op.len() - 1;
                out.push(token("operator", op, p.span(), all[last].span()));
                i = last;
            }
        }
        i += 1;
    }
}

/// Collects the nodes in reading order, with their depth.
#[derive(Default)]
struct Walk {
    nodes: Vec<Node>,
    depth: u32,
}

impl Walk {
    fn node(&mut self, kind: &str, name: String, span: Span, inside: impl FnOnce(&mut Self)) {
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

fn path_text(p: &syn::Path) -> String {
    p.segments
        .iter()
        .map(|s| s.ident.to_string())
        .collect::<Vec<_>>()
        .join("::")
}

fn written(t: &impl Spanned) -> String {
    t.span().source_text().unwrap_or_default()
}

impl<'a> Visit<'a> for Walk {
    fn visit_item(&mut self, i: &'a syn::Item) {
        use syn::Item::*;
        let (kind, name) = match i {
            Const(x) => ("ItemConst", x.ident.to_string()),
            Enum(x) => ("ItemEnum", x.ident.to_string()),
            ExternCrate(x) => ("ItemExternCrate", x.ident.to_string()),
            Fn(x) => ("ItemFn", x.sig.ident.to_string()),
            ForeignMod(_) => ("ItemForeignMod", String::new()),
            Impl(x) => ("ItemImpl", written(&x.self_ty)),
            Macro(x) => ("ItemMacro", path_text(&x.mac.path)),
            Mod(x) => ("ItemMod", x.ident.to_string()),
            Static(x) => ("ItemStatic", x.ident.to_string()),
            Struct(x) => ("ItemStruct", x.ident.to_string()),
            Trait(x) => ("ItemTrait", x.ident.to_string()),
            TraitAlias(x) => ("ItemTraitAlias", x.ident.to_string()),
            Type(x) => ("ItemType", x.ident.to_string()),
            Union(x) => ("ItemUnion", x.ident.to_string()),
            Use(x) => ("ItemUse", written(&x.tree)),
            _ => ("Item", String::new()),
        };
        self.node(kind, name, i.span(), |w| visit::visit_item(w, i));
    }
    fn visit_impl_item_fn(&mut self, i: &'a syn::ImplItemFn) {
        self.node("ImplItemFn", i.sig.ident.to_string(), i.span(), |w| {
            visit::visit_impl_item_fn(w, i)
        });
    }
    fn visit_trait_item_fn(&mut self, i: &'a syn::TraitItemFn) {
        self.node("TraitItemFn", i.sig.ident.to_string(), i.span(), |w| {
            visit::visit_trait_item_fn(w, i)
        });
    }
    fn visit_field(&mut self, i: &'a syn::Field) {
        let name = i.ident.as_ref().map(|x| x.to_string()).unwrap_or_default();
        self.node("Field", name, i.span(), |w| visit::visit_field(w, i));
    }
    fn visit_variant(&mut self, i: &'a syn::Variant) {
        self.node("Variant", i.ident.to_string(), i.span(), |w| {
            visit::visit_variant(w, i)
        });
    }
    fn visit_fn_arg(&mut self, i: &'a syn::FnArg) {
        let kind = match i {
            syn::FnArg::Receiver(_) => "Receiver",
            syn::FnArg::Typed(_) => "FnArg",
        };
        self.node(kind, String::new(), i.span(), |w| visit::visit_fn_arg(w, i));
    }
    fn visit_local(&mut self, i: &'a syn::Local) {
        self.node("Local", String::new(), i.span(), |w| {
            visit::visit_local(w, i)
        });
    }
    fn visit_stmt_macro(&mut self, i: &'a syn::StmtMacro) {
        self.node("StmtMacro", path_text(&i.mac.path), i.span(), |w| {
            visit::visit_stmt_macro(w, i)
        });
    }
    fn visit_arm(&mut self, i: &'a syn::Arm) {
        self.node("Arm", String::new(), i.span(), |w| visit::visit_arm(w, i));
    }
    fn visit_pat(&mut self, i: &'a syn::Pat) {
        use syn::Pat::*;
        let (kind, name) = match i {
            Ident(x) => ("PatIdent", x.ident.to_string()),
            // these two hold an expression, which is visited as such
            Lit(_) | Path(_) => return visit::visit_pat(self, i),
            Or(_) => ("PatOr", String::new()),
            Range(_) => ("PatRange", String::new()),
            Reference(_) => ("PatReference", String::new()),
            Slice(_) => ("PatSlice", String::new()),
            Struct(x) => ("PatStruct", path_text(&x.path)),
            Tuple(_) => ("PatTuple", String::new()),
            TupleStruct(x) => ("PatTupleStruct", path_text(&x.path)),
            Type(_) => ("PatType", String::new()),
            Wild(_) => ("PatWild", String::new()),
            _ => ("Pat", String::new()),
        };
        self.node(kind, name, i.span(), |w| visit::visit_pat(w, i));
    }
    fn visit_type(&mut self, i: &'a syn::Type) {
        self.node("Type", written(i), i.span(), |w| visit::visit_type(w, i));
    }
    fn visit_expr(&mut self, i: &'a syn::Expr) {
        use syn::Expr::*;
        let none = String::new;
        let (kind, name) = match i {
            Array(_) => ("ExprArray", none()),
            Assign(_) => ("ExprAssign", none()),
            Async(_) => ("ExprAsync", none()),
            Await(_) => ("ExprAwait", none()),
            Binary(x) => ("ExprBinary", written(&x.op)),
            Block(_) => ("ExprBlock", none()),
            Break(_) => ("ExprBreak", none()),
            Call(_) => ("ExprCall", none()),
            Cast(_) => ("ExprCast", none()),
            Closure(_) => ("ExprClosure", none()),
            Const(_) => ("ExprConst", none()),
            Continue(_) => ("ExprContinue", none()),
            Field(x) => ("ExprField", written(&x.member)),
            ForLoop(_) => ("ExprForLoop", none()),
            If(_) => ("ExprIf", none()),
            Index(_) => ("ExprIndex", none()),
            Let(_) => ("ExprLet", none()),
            Lit(x) => ("ExprLit", written(x)),
            Loop(_) => ("ExprLoop", none()),
            Macro(x) => ("ExprMacro", path_text(&x.mac.path)),
            Match(_) => ("ExprMatch", none()),
            MethodCall(x) => ("ExprMethodCall", x.method.to_string()),
            Paren(_) => ("ExprParen", none()),
            Path(x) => ("ExprPath", path_text(&x.path)),
            Range(_) => ("ExprRange", none()),
            Reference(_) => ("ExprReference", none()),
            Repeat(_) => ("ExprRepeat", none()),
            Return(_) => ("ExprReturn", none()),
            Struct(x) => ("ExprStruct", path_text(&x.path)),
            Try(_) => ("ExprTry", none()),
            Tuple(_) => ("ExprTuple", none()),
            Unary(x) => ("ExprUnary", written(&x.op)),
            Unsafe(_) => ("ExprUnsafe", none()),
            While(_) => ("ExprWhile", none()),
            _ => ("Expr", none()),
        };
        self.node(kind, name, i.span(), |w| visit::visit_expr(w, i));
    }
}

// ───── Python ─────

const PY_SCRIPT: &str = r#"
import ast, io, json, keyword, sys, token, tokenize
src = sys.stdin.buffer.read().decode("utf-8", "replace")
MAX = 20000
def short(s):
    return s if len(s) <= 120 else s[:120] + "…"
tokens, nodes, notes = [], [], ""
try:
    for t in tokenize.generate_tokens(io.StringIO(src).readline):
        name = token.tok_name[t.type]
        if name in ("ENDMARKER", "NEWLINE", "NL", "ENCODING"):
            continue
        text = t.string
        if name in ("INDENT", "DEDENT"):
            kind, text = "layout", name
        elif name == "COMMENT":
            kind = "comment"
        elif name == "NAME":
            kind = "keyword" if keyword.iskeyword(text) else "name"
        elif name == "OP":
            kind = "delimiter" if text in "()[]{}" else "operator"
        else:
            kind = "literal"
        tokens.append({"line": t.start[0], "endLine": t.end[0], "kind": kind, "text": short(text)})
        if len(tokens) > MAX:
            break
except (tokenize.TokenError, SyntaxError) as e:
    notes = str(e)
def label(n):
    if isinstance(n, ast.Constant):
        return repr(n.value)
    for f in ("name", "id", "attr", "arg", "module"):
        v = getattr(n, f, None)
        if isinstance(v, str):
            return v
    op = getattr(n, "op", None)
    if op is not None:
        return type(op).__name__
    ops = getattr(n, "ops", None)
    if ops:
        return ", ".join(type(o).__name__ for o in ops)
    return ""
ok = False
try:
    todo = [(ast.parse(src), 0)]
    while todo and len(nodes) <= MAX:
        n, depth = todo.pop()
        line = getattr(n, "lineno", None)
        if line:
            nodes.append({"line": line, "endLine": getattr(n, "end_lineno", None) or line, "depth": depth, "kind": type(n).__name__, "name": short(label(n))})
            depth += 1
        todo.extend((c, depth) for c in reversed(list(ast.iter_child_nodes(n))))
    ok = True
except SyntaxError as e:
    notes = f"line {e.lineno}: {e.msg}"
except (ValueError, RecursionError, MemoryError) as e:
    notes = str(e) or type(e).__name__
print(json.dumps({"ok": ok, "tokens": tokens, "nodes": nodes, "notes": notes}))
"#;

fn python(code: &str) -> Syntax {
    let failed = |notes: String| Syntax {
        notes,
        ..Default::default()
    };
    let child = Command::new("python3")
        .args(["-I", "-c", PY_SCRIPT])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = match child {
        Ok(c) => c,
        Err(_) => return failed("python3 is not installed.".into()),
    };
    // the script reads everything before it writes anything: no pipe fills up on both sides
    if let Some(mut i) = child.stdin.take() {
        let _ = i.write_all(code.as_bytes());
    }
    match child.wait_with_output() {
        Ok(o) => serde_json::from_slice(&o.stdout)
            .unwrap_or_else(|_| failed(String::from_utf8_lossy(&o.stderr).trim().to_string())),
        Err(e) => failed(e.to_string()),
    }
}

#[cfg(test)]
mod tests;
