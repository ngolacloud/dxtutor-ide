//! O programa de uma lição de um curso de contentores (ADR-0019 K7a): um só texto com o Dockerfile, os outros
//! ficheiros do contexto e os comandos que se correm. PURO.
//!
//! ```text
//! FROM alpine:3.24.4
//! COPY menu.txt /menu.txt
//! CMD ["cat", "/menu.txt"]
//!
//! ### menu.txt
//! rice and fish
//!
//! ### $ docker run --rm app
//! ```
//!
//! - O que vem antes do primeiro `### ` é o `Dockerfile` (o `Containerfile` num curso de Podman).
//! - `### <caminho>` começa outro ficheiro do contexto.
//! - `### $ <comando>` é um comando da gramática dos cursos ([`crate::podcmd`]); as palavras separam-se por espaços e
//!   agrupam-se com `'…'` ou `"…"`. Não há shell: nem variáveis, nem `|`, nem `&&`.
//! - Sem nenhum `build`, a construção `build -t app .` vem primeiro; sem nenhum comando, corre-se `run --rm app`.
//!
//! O aluno pode mudar o texto todo, comandos incluídos: quem decide o que corre é a IDE, que volta a ler cada comando e
//! cada Dockerfile (`tutor_course_env::practice`).

use std::collections::{BTreeMap, BTreeSet};

use crate::lesson::Block;
use crate::podcmd::{self, Flavour, Op, PodCommand};
use crate::project::safe_project_path;

/// O que separa as partes do programa. É um comentário num Dockerfile.
const MARK: &str = "### ";
/// Máximo de comandos e de ficheiros de um programa.
const MAX_COMMANDS: usize = 24;
const MAX_FILES: usize = 24;

/// Um comando do programa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Command {
    /// Como se escreveu (`docker run --rm app`).
    pub shown: String,
    pub argv: Vec<String>,
    pub cmd: PodCommand,
}

impl Command {
    /// A saída deste comando não se mostra quando corre bem: a da construção muda com o motor, e as outras são o nome
    /// ou o id do que se criou.
    pub fn is_quiet(&self) -> bool {
        match &self.cmd.op {
            Op::Build { .. } | Op::VolumeCreate { .. } | Op::Stop { .. } => true,
            Op::Run(r) => r.detach,
            _ => false,
        }
    }
}

/// Um programa já lido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    /// Os ficheiros do contexto (caminho relativo → conteúdo).
    pub files: BTreeMap<String, String>,
    pub commands: Vec<Command>,
}

/// Lê o programa `text` de um curso de `flavour`. `prepared` diz se uma referência é uma imagem do curso.
pub fn parse(
    text: &str,
    flavour: Flavour,
    prepared: &dyn Fn(&str) -> bool,
) -> Result<Program, String> {
    let main = flavour.main_file();
    let (files, lines) = sections(text, main, flavour.binary())?;
    let mut commands: Vec<Command> = Vec::new();
    for (at, shown) in lines {
        commands.push(command_of(&shown, flavour).map_err(|e| format!("{at}: {e}"))?);
    }
    if files[main].trim().is_empty() {
        return Err(format!("the program has no {main}"));
    }

    let bin = flavour.binary();
    if commands.is_empty() {
        commands.push(command_of(&format!("{bin} run --rm app"), flavour)?);
    }
    if !commands
        .iter()
        .any(|c| matches!(c.cmd.op, Op::Build { .. }))
    {
        commands.insert(0, command_of(&format!("{bin} build -t app ."), flavour)?);
    }
    let numbered: Vec<(usize, &PodCommand)> = commands
        .iter()
        .enumerate()
        .map(|(i, c)| (i + 1, &c.cmd))
        .collect();
    let names: BTreeSet<String> = files.keys().cloned().collect();
    if let Some(e) = podcmd::check_sequence(&numbered, &names, Some(prepared)).first() {
        return Err(e.clone());
    }
    Ok(Program { files, commands })
}

/// Os ficheiros de um programa (caminho → conteúdo) e os comandos, cada um com a linha onde está (`line 3`).
pub(crate) type Sections = (BTreeMap<String, String>, Vec<(String, String)>);

/// Separa o texto de um programa nos seus ficheiros e comandos. `main` é o ficheiro que vem antes do primeiro `### `;
/// `binary` é o programa dos comandos, para as mensagens.
pub(crate) fn sections(text: &str, main: &str, binary: &str) -> Result<Sections, String> {
    let mut files: BTreeMap<String, String> = BTreeMap::new();
    let mut commands: Vec<(String, String)> = Vec::new();
    // O ficheiro que se está a ler; `None` depois de um comando.
    let mut open: Option<(String, Vec<&str>)> = Some((main.to_string(), Vec::new()));
    for (n, line) in text.lines().enumerate() {
        let at = format!("line {}", n + 1);
        let Some(rest) = line.strip_prefix(MARK) else {
            match &mut open {
                Some((_, body)) => body.push(line),
                None if line.trim().is_empty() => {}
                None => {
                    return Err(format!(
                        "{at}: only another `### …` line can follow a command"
                    ))
                }
            }
            continue;
        };
        if let Some((name, body)) = open.take() {
            files.insert(name, joined(&body));
        }
        let rest = rest.trim();
        if let Some(command) = rest.strip_prefix("$ ") {
            if commands.len() == MAX_COMMANDS {
                return Err(format!("{at}: at most {MAX_COMMANDS} commands"));
            }
            commands.push((at, command.trim().to_string()));
            continue;
        }
        if !safe_project_path(rest) {
            return Err(format!(
                "{at}: `{rest}` is not a file name (write `### name` for a file, `### $ {binary} …` for a command)"
            ));
        }
        if files.contains_key(rest) {
            return Err(format!("{at}: `{rest}` is written twice"));
        }
        if files.len() == MAX_FILES {
            return Err(format!("{at}: at most {MAX_FILES} files"));
        }
        open = Some((rest.to_string(), Vec::new()));
    }
    if let Some((name, body)) = open {
        files.insert(name, joined(&body));
    }
    Ok((files, commands))
}

/// Os programas da lição de `step` que não se conseguem ler (vazio = nenhum). O de um bloco `fail` pode ser um deles, de
/// propósito: só o corrigido conta.
pub fn problems(course: &crate::Course, step: &crate::Step) -> Vec<String> {
    let images: Vec<crate::ImageRef> = step
        .build
        .cache
        .iter()
        .flat_map(|c| &c.dependencies)
        .filter_map(|l| crate::image_reference(l).ok())
        .collect();
    let prepared = |r: &str| images.iter().any(|i| i.matches(r));
    step.lesson
        .iter()
        .filter_map(|b| {
            let code = match b {
                Block::Run { code, .. } | Block::Trace { code, .. } => code,
                Block::Fail { fixed, .. } if !fixed.is_empty() => fixed,
                _ => return None,
            };
            let why = parse(code, Flavour::of_course(course), &prepared).err()?;
            Some(format!("block `{}`: {why}", b.id()))
        })
        .collect()
}

/// O conteúdo de um ficheiro: sem as linhas vazias do fim, com um fim de linha.
fn joined(body: &[&str]) -> String {
    let text = body.join("\n");
    let text = text.trim_end();
    if text.is_empty() {
        String::new()
    } else {
        format!("{text}\n")
    }
}

fn command_of(shown: &str, flavour: Flavour) -> Result<Command, String> {
    let argv = words(shown)?;
    if argv.first().map(String::as_str) != Some(flavour.binary()) {
        return Err(format!(
            "a command of this course starts with `{}`",
            flavour.binary()
        ));
    }
    Ok(Command {
        shown: shown.to_string(),
        cmd: podcmd::parse(&argv).map_err(|e| e.replace(" in a check", " here"))?,
        argv,
    })
}

/// As palavras de um comando: espaços separam, `'…'` e `"…"` agrupam. O que uma shell faria a mais recusa-se, em vez de
/// passar à letra.
pub(crate) fn words(s: &str) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut word: Option<String> = None;
    let mut quote: Option<char> = None;
    for c in s.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => word.get_or_insert_with(String::new).push(c),
            (None, '\'' | '"') => {
                quote = Some(c);
                word.get_or_insert_with(String::new);
            }
            (None, c) if c.is_whitespace() => out.extend(word.take()),
            (None, '|' | '&' | ';' | '<' | '>' | '`' | '$' | '\\') => {
                return Err(format!(
                    "there is no shell here: `{c}` only works inside quotes, as in `sh -c '…'`"
                ))
            }
            (None, c) => word.get_or_insert_with(String::new).push(c),
        }
    }
    if quote.is_some() {
        return Err("a quote is not closed".into());
    }
    out.extend(word);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> Result<Program, String> {
        parse(text, Flavour::Docker, &|r| r == "alpine:3.24.4")
    }

    fn shown(p: &Program) -> Vec<&str> {
        p.commands.iter().map(|c| c.shown.as_str()).collect()
    }

    #[test]
    fn a_dockerfile_alone_is_built_and_run() {
        let p = read("FROM alpine:3.24.4\nCMD [\"echo\", \"hi\"]\n").unwrap();
        assert_eq!(p.files.keys().collect::<Vec<_>>(), ["Dockerfile"]);
        assert_eq!(shown(&p), ["docker build -t app .", "docker run --rm app"]);
        assert!(p.commands[0].is_quiet() && !p.commands[1].is_quiet());
        let p = parse("FROM scratch\n", Flavour::Podman, &|_| false).unwrap();
        assert_eq!(p.files.keys().collect::<Vec<_>>(), ["Containerfile"]);
        assert_eq!(shown(&p), ["podman build -t app .", "podman run --rm app"]);
    }

    #[test]
    fn files_and_commands_are_read_in_order() {
        let p = read(
            "FROM alpine:3.24.4\nCOPY src/a.txt /a.txt\n\n### src/a.txt\nrice\n\nfish\n\n\
             ### $ docker volume create data\n\n\
             ### $ docker run --rm -v data:/d app sh -c 'cat /a.txt | wc -l'\n",
        )
        .unwrap();
        assert_eq!(
            p.files["Dockerfile"],
            "FROM alpine:3.24.4\nCOPY src/a.txt /a.txt\n"
        );
        assert_eq!(p.files["src/a.txt"], "rice\n\nfish\n");
        assert_eq!(shown(&p)[0], "docker build -t app .");
        assert_eq!(p.commands[2].argv.last().unwrap(), "cat /a.txt | wc -l");
        assert!(p.commands[1].is_quiet());
    }

    #[test]
    fn an_explicit_build_is_kept_where_it_is() {
        let p = read(
            "FROM alpine:3.24.4\n### $ docker build -t menu:1 .\n### $ docker run --rm menu:1 true\n",
        )
        .unwrap();
        assert_eq!(p.commands.len(), 2);
    }

    #[test]
    fn what_cannot_run_says_why() {
        let base = "FROM alpine:3.24.4\n";
        for (rest, why) in [
            ("### two words\n", "line 2: `two words` is not a file name"),
            ("### ../x\n", "is not a file name"),
            ("### a\n### a\n", "line 3: `a` is written twice"),
            ("### Dockerfile\n", "`Dockerfile` is written twice"),
            ("### $ podman run --rm app\n", "starts with `docker`"),
            ("### $ docker push app\n", "line 2:"),
            ("### $ docker run --privileged app\n", "line 2:"),
            ("### $ docker run -v /:/host app\n", "line 2:"),
            ("### $ docker run --rm app | wc\n", "there is no shell here"),
            ("### $ docker run --rm app 'x\n", "a quote is not closed"),
            ("### $ docker run --rm app\nls\n", "line 3: only another"),
            (
                "### $ docker run --rm nginx:1\n",
                "`nginx:1` is neither built",
            ),
            ("### $ docker logs web\n", "container `web` is not started"),
        ] {
            let e = read(&format!("{base}{rest}")).unwrap_err();
            assert!(e.contains(why), "{rest:?}: {e}");
        }
        assert!(read("\n### a.txt\nx\n")
            .unwrap_err()
            .contains("has no Dockerfile"));
        let many = format!("{base}{}", "### $ docker run --rm app\n".repeat(25));
        assert!(read(&many).unwrap_err().contains("at most 24 commands"));
    }
}
