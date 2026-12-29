//! O programa de uma lição do curso do Delonix (ADR-0019 K9d): um só texto com os ficheiros e os comandos. PURO.
//!
//! ```text
//! apiVersion: compute.delonix.io/v1beta1
//! kind: Pod
//! …
//!
//! ### compose.yaml
//! services:
//! …
//!
//! ### $ delonix manifest render -f app.yaml
//! ### $ delonix compose config -f compose.yaml -p shop
//! ```
//!
//! - O que vem antes do primeiro `### ` é o `app.yaml`, ou o `compose.yaml` se tiver `services:` encostado à margem;
//!   `### <caminho>` começa outro ficheiro.
//! - `### $ <comando>` é um dos dois comandos do Delonix que só lêem ficheiros, os mesmos das verificações
//!   ([`crate::toolcheck::parse_command`]).
//! - Sem nenhum comando, cada ficheiro YAML corre com o seu: `compose config` num compose, `manifest render` nos outros.

use std::collections::BTreeMap;

use crate::lesson::Block;
use crate::podlesson::{sections, words};
use crate::toolcheck::{self, ToolCommand};

/// O ficheiro que vem antes do primeiro `### `, quando é um manifesto.
pub const MANIFEST_FILE: &str = "app.yaml";
/// O ficheiro que vem antes do primeiro `### `, quando é um compose.
pub const COMPOSE_FILE: &str = "compose.yaml";
/// O projecto de um `compose config` que ninguém escreveu.
const PROJECT: &str = "app";

const ALLOWED: &str =
    "`delonix manifest render -f <file>` and `delonix compose config -f <file> -p <project>`";

/// Um programa já lido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    /// Os ficheiros (caminho relativo → conteúdo).
    pub files: BTreeMap<String, String>,
    /// Só `manifest render` e `compose config`, cada um sobre um ficheiro do programa.
    pub commands: Vec<ToolCommand>,
}

/// Lições destas: as do curso do Delonix.
pub fn applies(course: &crate::Course) -> bool {
    course.subject == "delonix"
}

fn is_yaml(file: &str) -> bool {
    file.ends_with(".yaml") || file.ends_with(".yml")
}

fn is_compose(text: &str) -> bool {
    text.lines().any(|l| l.starts_with("services:"))
}

/// Lê o programa `text`.
pub fn parse(text: &str) -> Result<Program, String> {
    let (mut files, lines) = sections(text, MANIFEST_FILE, "delonix")?;
    // Um programa pode começar logo por um ficheiro com nome.
    if files[MANIFEST_FILE].trim().is_empty() {
        files.remove(MANIFEST_FILE);
    } else if is_compose(&files[MANIFEST_FILE]) {
        let first = files.remove(MANIFEST_FILE).unwrap_or_default();
        if files.insert(COMPOSE_FILE.into(), first).is_some() {
            return Err(format!(
                "`{COMPOSE_FILE}` is written twice: the text before the first `### ` line is a compose file, which gets that name"
            ));
        }
    }
    if !files.keys().any(|f| is_yaml(f)) {
        return Err("the program has no manifest and no compose file".into());
    }
    let mut commands = Vec::new();
    for (at, shown) in lines {
        let (cmd, file) = command(&shown).map_err(|e| format!("{at}: {e}"))?;
        if !files.contains_key(&file) {
            return Err(format!("{at}: `{file}` is not a file of this program"));
        }
        commands.push(cmd);
    }
    if commands.is_empty() {
        commands = files
            .iter()
            .filter(|(f, _)| is_yaml(f))
            .map(|(f, text)| match is_compose(text) {
                true => ToolCommand::DelonixComposeConfig {
                    file: f.clone(),
                    project: PROJECT.into(),
                },
                false => ToolCommand::DelonixManifestRender { file: f.clone() },
            })
            .collect();
    }
    Ok(Program { files, commands })
}

/// O comando e o ficheiro que ele lê.
fn command(shown: &str) -> Result<(ToolCommand, String), String> {
    let refused = || format!("`{shown}` does not run here: only {ALLOWED}");
    let cmd = toolcheck::parse_command(&words(shown)?).map_err(|_| refused())?;
    let file = match &cmd {
        ToolCommand::DelonixManifestRender { file }
        | ToolCommand::DelonixComposeConfig { file, .. } => file.clone(),
        _ => return Err(refused()),
    };
    Ok((cmd, file))
}

/// Os programas da lição de `step` que não se conseguem ler (vazio = nenhum). O de um bloco `fail` pode ser um deles, de
/// propósito: só o corrigido conta.
pub fn problems(step: &crate::Step) -> Vec<String> {
    step.lesson
        .iter()
        .filter_map(|b| {
            let code = match b {
                Block::Run { code, .. } | Block::Trace { code, .. } => code,
                Block::Fail { fixed, .. } if !fixed.is_empty() => fixed,
                _ => return None,
            };
            let why = parse(code).err()?;
            Some(format!("block `{}`: {why}", b.id()))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const POD: &str = "apiVersion: compute.delonix.io/v1beta1\nkind: Pod\n";
    const COMPOSE: &str = "services:\n  web:\n    image: nginx:1.27\n";

    fn shown(p: &Program) -> Vec<String> {
        p.commands.iter().map(ToolCommand::display).collect()
    }

    #[test]
    fn a_manifest_alone_is_rendered() {
        let p = parse(POD).unwrap();
        assert_eq!(shown(&p), ["delonix manifest render -f app.yaml"]);
        assert_eq!(p.files.keys().collect::<Vec<_>>(), ["app.yaml"]);
    }

    #[test]
    fn a_compose_alone_is_resolved() {
        let p = parse(COMPOSE).unwrap();
        assert_eq!(shown(&p), ["delonix compose config -f compose.yaml -p app"]);
        assert_eq!(p.files.keys().collect::<Vec<_>>(), ["compose.yaml"]);
        // `services:` recuado é um campo de outra coisa.
        let p = parse(&format!("{POD}spec:\n  services: []\n")).unwrap();
        assert_eq!(shown(&p), ["delonix manifest render -f app.yaml"]);
    }

    #[test]
    fn several_files_and_commands_run_as_written() {
        let two = format!("{POD}### net.yaml\nkind: Network\n### notes.txt\nhi\n");
        assert_eq!(
            shown(&parse(&two).unwrap()),
            [
                "delonix manifest render -f app.yaml",
                "delonix manifest render -f net.yaml"
            ]
        );
        let p = parse(&format!("{two}### $ delonix manifest render -f net.yaml\n")).unwrap();
        assert_eq!(shown(&p), ["delonix manifest render -f net.yaml"]);
        let p = parse(&format!(
            "### shop/compose.yaml\n{COMPOSE}### $ delonix compose config -f shop/compose.yaml -p shop\n"
        ))
        .unwrap();
        assert!(!p.files.contains_key("app.yaml"));
        assert_eq!(
            shown(&p),
            ["delonix compose config -f shop/compose.yaml -p shop"]
        );
    }

    #[test]
    fn what_cannot_run_says_why() {
        for (rest, why) in [
            (
                "### $ delonix manifest render -f web.yaml\n",
                "line 3: `web.yaml` is not a file",
            ),
            ("### $ delonix apply -f app.yaml\n", "does not run here"),
            ("### $ delonix compose up\n", "does not run here"),
            ("### $ kubectl kustomize .\n", "does not run here"),
            ("### $ docker build -t app .\n", "does not run here"),
            (
                "### $ delonix manifest render -f app.yaml | head\n",
                "there is no shell here",
            ),
        ] {
            let e = parse(&format!("{POD}{rest}")).unwrap_err();
            assert!(e.contains(why), "{rest:?}: {e}");
        }
        assert!(parse("\n").unwrap_err().contains("no manifest"));
        assert!(parse(&format!("{COMPOSE}### compose.yaml\n{COMPOSE}"))
            .unwrap_err()
            .contains("written twice"));
    }
}
