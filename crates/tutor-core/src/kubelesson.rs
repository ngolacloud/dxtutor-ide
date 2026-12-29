//! O programa de uma lição do curso de Kubernetes (ADR-0019 K8a): um só texto com os manifestos e os comandos. PURO.
//!
//! ```text
//! apiVersion: v1
//! kind: Pod
//! …
//!
//! ### service.yaml
//! apiVersion: v1
//! …
//!
//! ### $ kubectl apply -f app.yaml
//! ### $ kubectl get pods
//! ```
//!
//! - O que vem antes do primeiro `### ` é o `app.yaml`; `### <caminho>` começa outro ficheiro.
//! - `### $ <comando>` é `kubectl kustomize <pasta>`, que não precisa de cluster, ou um comando do cluster de prática
//!   ([`crate::livecheck`]).
//! - Sem nenhum comando, os manifestos juntam-se com `kubectl kustomize` e mostra-se o que se enviaria.
//!
//! Sem um comando do cluster, o programa corre sem ele, e quem procura os erros é o leitor do dxtutor
//! ([`crate::manifest`]). Com um, quem responde é o Kubernetes, num namespace novo que se apaga no fim.

use std::collections::BTreeMap;

use crate::lesson::Block;
use crate::livecheck::{self, LiveCommand};
use crate::podlesson::{sections, words};
use crate::toolcheck::{self, ToolCommand};

/// O ficheiro que vem antes do primeiro `### `.
pub const MAIN_FILE: &str = "app.yaml";
/// O nome com que uma pasta diz ao Kustomize o que construir.
const KUSTOMIZATION: &str = "kustomization.yaml";

/// O que um comando faz.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// `kubectl kustomize <pasta>`: junta os ficheiros, sem cluster.
    Kustomize { dir: String },
    /// Um comando do cluster de prática.
    Live(LiveCommand),
}

/// Um comando do programa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Command {
    /// Como se escreveu (`kubectl get pods`).
    pub shown: String,
    pub action: Action,
}

impl Command {
    /// Uma espera que pode acabar mal sem ser o fim: numa lição, uma versão má que não chega a ficar pronta é o que se
    /// quer ver antes de a desfazer.
    pub fn may_fail(&self) -> bool {
        matches!(
            self.action,
            Action::Live(LiveCommand::RolloutStatus { .. } | LiveCommand::Wait { .. })
        )
    }
}

/// Um programa já lido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    /// Os ficheiros (caminho relativo → conteúdo).
    pub files: BTreeMap<String, String>,
    pub commands: Vec<Command>,
    /// Sem comandos nem Kustomize no texto: os manifestos lêem-se um a um, com o nome do ficheiro de cada um.
    pub plain: bool,
}

impl Program {
    /// Precisa do cluster de prática.
    pub fn is_live(&self) -> bool {
        self.commands
            .iter()
            .any(|c| matches!(c.action, Action::Live(_)))
    }

    /// Os manifestos: os ficheiros YAML que não dizem ao Kustomize o que fazer.
    pub fn manifests(&self) -> impl Iterator<Item = (&String, &String)> {
        self.files
            .iter()
            .filter(|(f, _)| is_yaml(f) && !is_kustomization(f))
    }
}

/// Lições destas: as do curso de Kubernetes. Os outros cursos em `yaml` lêem os seus ficheiros de outra maneira.
pub fn applies(course: &crate::Course) -> bool {
    course.subject == "kubernetes"
}

fn is_yaml(file: &str) -> bool {
    file.ends_with(".yaml") || file.ends_with(".yml")
}

fn is_kustomization(file: &str) -> bool {
    file.rsplit('/').next() == Some(KUSTOMIZATION)
}

/// Lê o programa `text`.
pub fn parse(text: &str) -> Result<Program, String> {
    let (mut files, lines) = sections(text, MAIN_FILE, "kubectl")?;
    // Um programa pode começar logo por um ficheiro com nome (`### base/deployment.yaml`).
    if files[MAIN_FILE].trim().is_empty() {
        files.remove(MAIN_FILE);
    }
    if !files.keys().any(|f| is_yaml(f)) {
        return Err("the program has no manifest".into());
    }
    let mut commands = Vec::new();
    for (at, shown) in lines {
        let action = action_of(&shown).map_err(|e| format!("{at}: {e}"))?;
        match &action {
            Action::Live(LiveCommand::Apply { file }) if !files.contains_key(file) => {
                return Err(format!("{at}: `{file}` is not a file of this program"));
            }
            Action::Kustomize { dir } if !files.contains_key(&kustomization_of(dir)) => {
                return Err(format!(
                    "{at}: `{}` is not a file of this program",
                    kustomization_of(dir)
                ));
            }
            _ => {}
        }
        commands.push(Command { shown, action });
    }
    let mut plain = false;
    if commands.is_empty() {
        if !files.contains_key(KUSTOMIZATION) {
            if let Some(f) = files.keys().find(|f| is_kustomization(f)) {
                let dir = f.trim_end_matches(KUSTOMIZATION).trim_end_matches('/');
                return Err(format!(
                    "say which folder to build, as in `### $ kubectl kustomize {dir}`"
                ));
            }
            let mut list = String::from("resources:\n");
            for f in files.keys().filter(|f| is_yaml(f)) {
                list.push_str(&format!("  - {f}\n"));
            }
            files.insert(KUSTOMIZATION.into(), list);
            plain = true;
        }
        commands.push(Command {
            shown: "kubectl kustomize .".into(),
            action: Action::Kustomize { dir: ".".into() },
        });
    }
    Ok(Program {
        files,
        commands,
        plain,
    })
}

fn kustomization_of(dir: &str) -> String {
    match dir.trim_end_matches('/') {
        "." => KUSTOMIZATION.to_string(),
        d => format!("{}/{KUSTOMIZATION}", d.trim_start_matches("./")),
    }
}

fn action_of(shown: &str) -> Result<Action, String> {
    let argv = words(shown)?;
    if argv.first().map(String::as_str) != Some("kubectl") {
        return Err("a command of this course starts with `kubectl`".into());
    }
    if argv.get(1).map(String::as_str) == Some("kustomize") {
        return match toolcheck::parse_command(&argv) {
            Ok(ToolCommand::KubectlKustomize { dir }) => Ok(Action::Kustomize { dir }),
            _ => Err("write `kubectl kustomize <folder>`, with a folder of this program".into()),
        };
    }
    livecheck::parse_live_command(&argv)
        .map(Action::Live)
        .map_err(|_| {
            format!(
                "`{shown}` does not run here: only `kubectl kustomize <folder>`, {}",
                livecheck::ALLOWED_LIVE
            )
        })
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

    const POD: &str = "apiVersion: v1\nkind: Pod\n";

    fn shown(p: &Program) -> Vec<&str> {
        p.commands.iter().map(|c| c.shown.as_str()).collect()
    }

    #[test]
    fn manifests_alone_are_built_without_a_cluster() {
        let p = parse(&format!("{POD}\n### service.yaml\nkind: Service\n")).unwrap();
        assert_eq!(shown(&p), ["kubectl kustomize ."]);
        assert!(!p.is_live() && p.plain);
        assert_eq!(
            p.files["kustomization.yaml"],
            "resources:\n  - app.yaml\n  - service.yaml\n"
        );
        assert_eq!(p.manifests().count(), 2);
    }

    #[test]
    fn a_program_can_start_with_a_named_file() {
        let p = parse(
            "### base/pod.yaml\nkind: Pod\n### base/kustomization.yaml\nresources: [pod.yaml]\n### $ kubectl kustomize base\n",
        )
        .unwrap();
        assert!(!p.files.contains_key("app.yaml") && !p.is_live() && !p.plain);
        assert_eq!(
            p.commands[0].action,
            Action::Kustomize { dir: "base".into() }
        );
    }

    #[test]
    fn cluster_commands_make_it_live() {
        let p = parse(&format!(
            "{POD}### $ kubectl apply -f app.yaml\n### $ kubectl wait --for=condition=Ready pod/menu\n\
             ### $ kubectl get pods -l app=menu\n### $ kubectl get pod menu -o jsonpath='{{.status.phase}}'\n"
        ))
        .unwrap();
        assert!(p.is_live() && !p.files.contains_key("kustomization.yaml"));
        assert_eq!(
            p.commands.iter().map(Command::may_fail).collect::<Vec<_>>(),
            [false, true, false, false]
        );
        let Action::Live(get) = &p.commands[3].action else {
            panic!()
        };
        assert_eq!(get.args().last().unwrap(), "jsonpath={.status.phase}");
    }

    #[test]
    fn what_cannot_run_says_why() {
        for (rest, why) in [
            (
                "### $ kubectl apply -f web.yaml\n",
                "line 3: `web.yaml` is not a file",
            ),
            (
                "### $ kubectl kustomize prod\n",
                "`prod/kustomization.yaml` is not a file",
            ),
            ("### $ kubectl kustomize ../x\n", "a folder of this program"),
            ("### $ kubectl delete pod menu\n", "does not run here"),
            (
                "### $ kubectl get pods -n kube-system\n",
                "does not run here",
            ),
            ("### $ kubectl get pods | wc\n", "there is no shell here"),
            ("### $ helm install x\n", "starts with `kubectl`"),
            (
                "### prod/kustomization.yaml\nresources: []\n",
                "`### $ kubectl kustomize prod`",
            ),
        ] {
            let e = parse(&format!("{POD}{rest}")).unwrap_err();
            assert!(e.contains(why), "{rest:?}: {e}");
        }
        assert_eq!(parse("\n").unwrap_err(), "the program has no manifest");
    }
}
