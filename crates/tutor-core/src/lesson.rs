//! A lição interactiva de um passo `concept`: uma sequência de blocos no lugar de um texto corrido.
//!
//! O texto vem intercalado com código que se corre ali mesmo ([`Block::Run`]), código que NÃO compila e o erro que o
//! compilador dá ([`Block::Fail`]), a memória passo a passo ([`Block::Trace`]), perguntas ([`Block::Ask`]) e tabelas.
//! Cada texto existe em inglês e em português de Angola ([`Text`]): a UI mostra a língua activa da IDE. Os blocos de
//! código são PROVADOS (`dxt plugin test`): o que se diz que corre corre com essa saída, e o que se diz que falha falha
//! com esse erro.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

/// Um texto nas línguas da IDE. No TOML, uma string é o inglês; uma tabela `{ en = "…", pt = "…" }` traz as duas.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "TextIn")]
pub struct Text {
    pub en: String,
    /// Português de Angola; vazio = ainda sem tradução (mostra-se o inglês).
    pub pt: String,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum TextIn {
    Plain(String),
    Both(Both),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Both {
    en: String,
    #[serde(default)]
    pt: String,
}

impl From<TextIn> for Text {
    fn from(t: TextIn) -> Text {
        match t {
            TextIn::Plain(en) => Text {
                en,
                pt: String::new(),
            },
            TextIn::Both(Both { en, pt }) => Text { en, pt },
        }
    }
}

impl Text {
    pub fn is_empty(&self) -> bool {
        self.en.trim().is_empty() && self.pt.trim().is_empty()
    }
}

/// O tom de uma nota.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    /// A ideia a levar da lição.
    Key,
    Tip,
    Warning,
}

/// Um bloco de uma lição. O `id` é único na lição (progresso, prova do conteúdo).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Block {
    /// Texto (markdown): um `## título` abre uma secção do índice da lição.
    Text { id: String, md: Text },
    /// Um destaque.
    Note { id: String, tone: Tone, md: Text },
    /// Um programa completo que corre e escreve exactamente `output`.
    Run {
        id: String,
        code: String,
        output: String,
        #[serde(default)]
        note: Text,
    },
    /// Um programa que NÃO compila (ou falha a correr) e o que o erro traz (`E0382`, `panicked`).
    Fail {
        id: String,
        code: String,
        error: String,
        /// Como ler o erro (mostrado depois de o correr).
        note: Text,
        /// O mesmo programa corrigido, que corre.
        #[serde(default)]
        fixed: String,
    },
    /// O programa passo a passo: a linha, o que acontece e como fica a memória.
    Trace {
        id: String,
        code: String,
        frames: Vec<Frame>,
    },
    /// Uma pergunta de escolha sobre o que se acabou de ler.
    Ask {
        id: String,
        question: Text,
        #[serde(default)]
        code: String,
        options: Vec<Text>,
        /// O índice da opção certa.
        answer: usize,
        why: Text,
    },
    /// Uma tabela (o resumo da lição, uma comparação).
    Table {
        id: String,
        head: Vec<Text>,
        rows: Vec<Vec<Text>>,
    },
}

/// Um passo de um [`Block::Trace`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Frame {
    /// A linha do código (a contar de 1).
    pub line: usize,
    pub note: Text,
    #[serde(default)]
    pub stack: Vec<Slot>,
    #[serde(default)]
    pub heap: Vec<Cell>,
}

/// Uma variável na pilha.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Slot {
    pub name: String,
    /// O valor que está na pilha (`ptr · len 4 · cap 4`).
    #[serde(default)]
    pub value: String,
    /// A célula do heap ou a variável da pilha para que aponta.
    #[serde(default)]
    pub to: String,
    #[serde(default)]
    pub state: SlotState,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SlotState {
    #[default]
    Live,
    /// O valor mudou de dono.
    Moved,
    /// O âmbito acabou.
    Dropped,
}

/// Um valor no heap.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cell {
    pub id: String,
    pub value: String,
}

impl Block {
    pub fn id(&self) -> &str {
        match self {
            Block::Text { id, .. }
            | Block::Note { id, .. }
            | Block::Run { id, .. }
            | Block::Fail { id, .. }
            | Block::Trace { id, .. }
            | Block::Ask { id, .. }
            | Block::Table { id, .. } => id,
        }
    }

    /// Todos os seus textos existem em português.
    pub fn is_translated(&self) -> bool {
        self.texts()
            .iter()
            .all(|t| t.en.trim().is_empty() || !t.pt.trim().is_empty())
    }

    fn texts(&self) -> Vec<&Text> {
        match self {
            Block::Text { md, .. } | Block::Note { md, .. } => vec![md],
            Block::Run { note, .. } | Block::Fail { note, .. } => vec![note],
            Block::Trace { frames, .. } => frames.iter().map(|f| &f.note).collect(),
            Block::Ask {
                question,
                options,
                why,
                ..
            } => [question, why].into_iter().chain(options).collect(),
            Block::Table { head, rows, .. } => head.iter().chain(rows.iter().flatten()).collect(),
        }
    }
}

/// As traduções da apresentação de um curso para português de Angola.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct CoursePt {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub title: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub summary: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub overview: String,
}

/// As traduções de uma unidade para português de Angola (o inglês é o próprio campo).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct UnitPt {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub title: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub intro: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub concepts: String,
}

/// As traduções de um passo.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct StepPt {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub title: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub intro: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub body: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub prompt: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub explanation: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub instructions: String,
}

/// O que se pede num desafio (apresentação).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Task {
    /// Escrever a função.
    #[default]
    Write,
    /// Corrigir um programa que não compila ou dá o resultado errado.
    Fix,
    /// Completar um programa.
    Complete,
}

/// Os problemas de uma lição, para quem a escreve.
pub fn problems(lesson: &[Block]) -> Vec<String> {
    let mut out = vec![];
    let mut seen = BTreeSet::new();
    for b in lesson {
        let id = b.id();
        let mut bad = |why: String| out.push(format!("block `{id}`: {why}"));
        if id.trim().is_empty() {
            bad("id is empty".into());
        } else if !seen.insert(id.to_string()) {
            bad("id is repeated in the lesson".into());
        }
        if b.texts()
            .iter()
            .any(|t| t.en.trim().is_empty() && !t.pt.trim().is_empty())
        {
            bad("a text has no English".into());
        }
        match b {
            Block::Text { md, .. } | Block::Note { md, .. } if md.is_empty() => {
                bad("`md` is empty".into())
            }
            Block::Run { code, .. } if code.trim().is_empty() => bad("`code` is empty".into()),
            Block::Fail { code, error, .. }
                if code.trim().is_empty() || error.trim().is_empty() =>
            {
                bad("`code` and `error` (what its output must say) are required".into())
            }
            Block::Trace { code, frames, .. } => {
                let lines = code.trim_matches('\n').lines().count();
                if frames.is_empty() {
                    bad("no frames".into());
                }
                for (i, f) in frames.iter().enumerate() {
                    if f.line == 0 || f.line > lines {
                        bad(format!("frame {}: there is no line {}", i + 1, f.line));
                    }
                    for s in f.stack.iter().filter(|s| !s.to.is_empty()) {
                        let cell = f.heap.iter().any(|c| c.id == s.to);
                        let slot = f.stack.iter().any(|o| o.name == s.to);
                        let what = match (cell, slot) {
                            (false, false) => "which is not there",
                            (true, true) => "which is both a variable and a heap cell",
                            _ => continue,
                        };
                        bad(format!(
                            "frame {}: `{}` points to `{}`, {what}",
                            i + 1,
                            s.name,
                            s.to
                        ));
                    }
                }
            }
            Block::Ask {
                options, answer, ..
            } if options.len() < 2 || *answer >= options.len() => {
                bad("needs two or more options and an `answer` among them".into())
            }
            Block::Table { head, rows, .. }
                if rows.is_empty() || rows.iter().any(|r| r.len() != head.len()) =>
            {
                bad("every row needs as many cells as the head".into())
            }
            _ => {}
        }
    }
    out
}

/// O que `code` usa e o desafio proíbe (`.clone()`), fora dos comentários e dos textos. É uma comparação de TEXTO: diz
/// ao aluno o que o desafio pede, não garante que não haja outra maneira de o escrever.
pub fn forbidden<'a>(code: &str, forbid: &'a [String]) -> Option<&'a str> {
    if forbid.is_empty() {
        return None;
    }
    let code = code_only(code);
    forbid
        .iter()
        .find(|f| !f.is_empty() && code.contains(f.as_str()))
        .map(String::as_str)
}

/// `code` sem comentários (`//`, `/* */` encaixados) e sem o conteúdo dos textos (`"…"`, `r#"…"#`) e dos caracteres
/// (`'"'`). Um `'a` (lifetime) fica como está.
fn code_only(code: &str) -> String {
    let c: Vec<char> = code.chars().collect();
    let at = |i: usize| c.get(i).copied().unwrap_or('\0');
    let mut out = String::with_capacity(code.len());
    let mut i = 0;
    while i < c.len() {
        match c[i] {
            '/' if at(i + 1) == '/' => {
                while i < c.len() && c[i] != '\n' {
                    i += 1;
                }
            }
            '/' if at(i + 1) == '*' => {
                let mut depth = 1;
                i += 2;
                while i < c.len() && depth > 0 {
                    match (c[i], at(i + 1)) {
                        ('/', '*') => (depth, i) = (depth + 1, i + 2),
                        ('*', '/') => (depth, i) = (depth - 1, i + 2),
                        _ => i += 1,
                    }
                }
                out.push(' ');
            }
            'r' if i == 0
                || !(at(i - 1).is_alphanumeric() || at(i - 1) == '_')
                || at(i - 1) == 'b' =>
            {
                let hashes = c[i + 1..].iter().take_while(|x| **x == '#').count();
                if at(i + 1 + hashes) != '"' {
                    out.push('r');
                    i += 1;
                    continue;
                }
                i += hashes + 2;
                while i < c.len() && !(c[i] == '"' && (1..=hashes).all(|h| at(i + h) == '#')) {
                    i += 1;
                }
                i += hashes + 1;
                out.push_str("\"\"");
            }
            '"' => {
                i += 1;
                while i < c.len() && c[i] != '"' {
                    i += if c[i] == '\\' { 2 } else { 1 };
                }
                i += 1;
                out.push_str("\"\"");
            }
            '\'' if at(i + 1) == '\\' => {
                i += 3;
                while i < c.len() && c[i] != '\'' && c[i] != '\n' {
                    i += 1;
                }
                i += 1;
                out.push_str("''");
            }
            '\'' if at(i + 2) == '\'' => {
                i += 3;
                out.push_str("''");
            }
            x => {
                out.push(x);
                i += 1;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lesson(toml: &str) -> Vec<Block> {
        #[derive(Deserialize)]
        struct L {
            lesson: Vec<Block>,
        }
        toml::from_str::<L>(toml).unwrap().lesson
    }

    #[test]
    fn a_lesson_reads_both_languages_and_every_kind_of_block() {
        let l = lesson(
            r####"
[[lesson]]
kind = "text"
id = "why"
md = { en = "## Why", pt = "## Porquê" }
[[lesson]]
kind = "note"
id = "k"
tone = "key"
md = "One owner."
[[lesson]]
kind = "run"
id = "r"
code = "fn main() {}"
output = ""
[[lesson]]
kind = "fail"
id = "f"
code = "fn main() { x }"
error = "E0425"
note = "x is not there"
[[lesson]]
kind = "trace"
id = "t"
code = "let s = 1;\nlet t = s;"
[[lesson.frames]]
line = 2
note = "moved"
stack = [{ name = "s", state = "moved" }, { name = "t", value = "ptr", to = "h" }]
heap = [{ id = "h", value = "hi" }]
[[lesson]]
kind = "ask"
id = "a"
question = "?"
options = ["1", { en = "two", pt = "dois" }]
answer = 1
why = "because"
[[lesson]]
kind = "table"
id = "s"
head = ["a", "b"]
rows = [["1", "2"]]
"####,
        );
        assert_eq!(problems(&l), Vec::<String>::new());
        let Block::Text { md, .. } = &l[0] else {
            panic!()
        };
        assert_eq!((md.en.as_str(), md.pt.as_str()), ("## Why", "## Porquê"));
        // what the UI gets is read back the same
        let json = serde_json::to_string(&l).unwrap();
        assert!(json.contains(r#""kind":"trace""#) && json.contains(r#""state":"moved""#));
        assert_eq!(serde_json::from_str::<Vec<Block>>(&json).unwrap(), l);
    }

    #[test]
    fn what_is_wrong_in_a_lesson_is_said() {
        let l = lesson(
            r####"
[[lesson]]
kind = "text"
id = "x"
md = ""
[[lesson]]
kind = "ask"
id = "x"
question = "?"
options = ["1"]
answer = 1
why = "w"
[[lesson]]
kind = "trace"
id = "t"
code = "let a = 1;"
[[lesson.frames]]
line = 2
note = "n"
stack = [{ name = "a", to = "gone" }]
[[lesson]]
kind = "table"
id = "s"
head = ["a", "b"]
rows = [["1"]]
[[lesson]]
kind = "note"
id = "n"
tone = "tip"
md = { en = "", pt = "só português" }
"####,
        );
        let p = problems(&l).join("\n");
        for want in [
            "`md` is empty",
            "id is repeated",
            "two or more options",
            "there is no line 2",
            "points to `gone`",
            "as many cells",
            "no English",
        ] {
            assert!(p.contains(want), "{want}: {p}");
        }
    }

    #[test]
    fn an_unknown_field_is_an_error_never_ignored() {
        #[derive(Debug, Deserialize)]
        struct L {
            #[allow(dead_code)]
            lesson: Vec<Block>,
        }
        let raw =
            "[[lesson]]\nkind = \"run\"\nid = \"r\"\ncode = \"x\"\noutput = \"\"\nouput = \"\"";
        assert!(toml::from_str::<L>(raw).is_err());
    }

    #[test]
    fn what_a_challenge_forbids_is_found_outside_comments() {
        let forbid = vec![".clone()".to_string()];
        assert_eq!(forbidden("let b = a.clone();", &forbid), Some(".clone()"));
        assert_eq!(forbidden("let b = a; // no .clone() here", &forbid), None);
        assert_eq!(
            forbidden(r#"let u = "http://x"; let b = a.clone();"#, &forbid),
            Some(".clone()")
        );
        assert_eq!(forbidden("x", &[]), None);
        for fine in [
            "let b = a; /* a.clone() /* nested */ .clone() */",
            r#"println!("no .clone() here");"#,
            r###"let t = r#"a "quoted" .clone()"#;"###,
            r#"let q = '"'; // .clone()"#,
            "let e = '\\''; let u = '\\u{22}'; // .clone()",
        ] {
            assert_eq!(forbidden(fine, &forbid), None, "{fine}");
        }
        for used in [
            r#"let q = '"'; let b = a.clone(); let r = '"';"#,
            "fn f<'a>(x: &'a str) -> String { x.clone() }",
            r##"let t = r#"x"#; a.clone()"##,
            r#"let t = br"x"; a.clone()"#,
            "/* note */ a.clone()",
        ] {
            assert!(forbidden(used, &forbid).is_some(), "{used}");
        }
    }

    #[test]
    fn a_pointer_that_names_a_variable_and_a_heap_cell_is_ambiguous() {
        let l = lesson(
            r#"
[[lesson]]
kind = "trace"
id = "t"
code = "x"
[[lesson.frames]]
line = 1
note = "n"
stack = [{ name = "a", value = "1", to = "text" }, { name = "text", value = "&a", to = "a" }]
heap = [{ id = "text", value = "hi" }]
"#,
        );
        let p = problems(&l);
        assert_eq!(p.len(), 1, "{p:?}");
        assert!(p[0].contains("both a variable and a heap cell"), "{p:?}");
    }
}
