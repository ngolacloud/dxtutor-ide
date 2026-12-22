//! Checkpoints dos ficheiros do projecto (F6), para voltar atrás depois de um turno.
//!
//! Antes da primeira alteração de ficheiros em cada turno, o loop tira um snapshot da
//! árvore de trabalho inteira (ficheiros seguidos e por seguir, respeitando o
//! `.gitignore`) como um commit git **que nenhum ramo vê**: é escrito com um *index*
//! temporário e guardado numa ref oculta `refs/dxtutor/cp/<sessão>/<n>`. O index, os
//! ramos e o stash do utilizador não são tocados.
//!
//! Voltar a um checkpoint repõe só os ficheiros que mudaram desde então e apaga os que
//! foram criados depois — sem reescrever os restantes (os builds incrementais não
//! recompilam tudo). A conversa não é editada: continua append-only, e a sessão avisa o
//! modelo do rewind na mensagem seguinte.
//!
//! Só existe em repositórios git; fora deles, `Checkpoints::new` devolve `None`.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;

use crate::tool::ToolCtx;
use crate::tools::run_process;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Checkpoint {
    pub id: u32,
    /// O pedido do utilizador que abriu o turno (para a lista na UI).
    pub label: String,
    pub created: u64,
    pub commit: String,
}

/// Phase 3 (the turn's diff in the chat): a file the turn changed, from its checkpoint to the end of the turn.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FileStat {
    pub path: String,
    /// `A` (created), `M` (changed) or `D` (deleted).
    pub status: String,
    /// Lines added and removed (`None`: a binary file).
    pub added: Option<u32>,
    pub removed: Option<u32>,
}

/// What a turn changed: its checkpoint (the files before) against the tree written when it ended (`tree`, kept so
/// the diff stays the turn's even after later turns change the files again).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TurnDiff {
    pub checkpoint: u32,
    pub tree: String,
    pub files: Vec<FileStat>,
    /// Files changed beyond the [`MAX_DIFF_FILES`] listed.
    pub more: usize,
}

/// One file of a turn's diff: the unified patch and both versions (each `None` when it does not exist on that
/// side, is binary or is bigger than [`MAX_DIFF_BYTES`] — `truncated` says the last).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FileDiff {
    pub patch: String,
    pub before: Option<String>,
    pub after: Option<String>,
    pub binary: bool,
    pub truncated: bool,
}

/// Files listed in a turn's diff.
pub const MAX_DIFF_FILES: usize = 300;
/// The bytes of a patch, and of each version of a file, sent to the UI.
pub const MAX_DIFF_BYTES: usize = 512 * 1024;

/// A tree id as `git write-tree` writes it (SHA-1 or SHA-256).
fn is_object_id(s: &str) -> bool {
    matches!(s.len(), 40 | 64) && s.bytes().all(|b| b.is_ascii_hexdigit())
}

pub struct Checkpoints {
    root: PathBuf,
    session: String,
    list: Mutex<Vec<Checkpoint>>,
}

fn ctx(root: &Path) -> ToolCtx {
    ToolCtx {
        root: root.to_path_buf(),
        cancel: Arc::new(AtomicBool::new(false)),
    }
}

/// Identidade dos commits de checkpoint. São commits internos (só uma ref oculta os vê),
/// por isso não usam a identidade do utilizador — e assim o `commit-tree` funciona numa
/// máquina sem `user.name`/`user.email` configurados, onde o git recusaria o commit.
const CHECKPOINT_IDENTITY: [(&str, &str); 4] = [
    ("GIT_AUTHOR_NAME", "dxtutor checkpoint"),
    ("GIT_AUTHOR_EMAIL", "dxtutor@localhost"),
    ("GIT_COMMITTER_NAME", "dxtutor checkpoint"),
    ("GIT_COMMITTER_EMAIL", "dxtutor@localhost"),
];

/// Corre `git` na raiz; com `index`, usa esse ficheiro de index em vez do do utilizador.
fn git(root: &Path, args: &[&str], index: Option<&Path>) -> Result<String, String> {
    git_env(root, args, index, &[])
}

/// Como [`git`], com variáveis de ambiente extra.
fn git_env(
    root: &Path,
    args: &[&str],
    index: Option<&Path>,
    env: &[(&str, &str)],
) -> Result<String, String> {
    let mut c = Command::new("git");
    c.args(args);
    if let Some(i) = index {
        c.env("GIT_INDEX_FILE", i);
    }
    c.envs(env.iter().copied());
    let r = run_process(c, root, Duration::from_secs(120), &ctx(root));
    if r.ok() {
        Ok(r.stdout.trim_end().to_string())
    } else {
        Err(format!(
            "git {}: {}",
            args.first().unwrap_or(&""),
            r.stderr.trim()
        ))
    }
}

/// A blob's bytes as they are (the [`git`] helper trims the end of its output).
fn git_raw(root: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let o = Command::new("git")
        .args(args)
        .current_dir(root)
        .output()
        .ok()?;
    o.status.success().then_some(o.stdout)
}

impl Checkpoints {
    /// `None` se `root` não é um repositório git (ou o git não está disponível).
    pub fn new(root: &Path, session: &str) -> Option<Self> {
        let inside = git(root, &["rev-parse", "--is-inside-work-tree"], None).ok()?;
        (inside == "true").then(|| Checkpoints {
            root: root.to_path_buf(),
            session: session
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
                .collect(),
            list: Mutex::new(vec![]),
        })
    }

    /// Escreve a árvore de trabalho actual como um tree object, sem tocar no index real.
    fn worktree_tree(&self) -> Result<String, String> {
        let tmp = crate::tools::unique_temp("dxtutor-cp", "index");
        // parte do index real (só re-hasheia o que mudou) — se não houver, começa vazio
        if let Ok(real) = git(&self.root, &["rev-parse", "--git-path", "index"], None) {
            let real = if Path::new(&real).is_absolute() {
                PathBuf::from(real)
            } else {
                self.root.join(real)
            };
            let _ = std::fs::copy(real, &tmp);
        }
        let r = git(&self.root, &["add", "-A", "--", "."], Some(&tmp))
            .and_then(|_| git(&self.root, &["write-tree"], Some(&tmp)));
        let _ = std::fs::remove_file(&tmp);
        r
    }

    /// Tira um checkpoint agora.
    pub fn snapshot(&self, label: &str) -> Result<Checkpoint, String> {
        let tree = self.worktree_tree()?;
        let msg = format!("dxtutor checkpoint: {label}");
        let commit = git_env(
            &self.root,
            &["commit-tree", &tree, "-m", &msg],
            None,
            &CHECKPOINT_IDENTITY,
        )?;
        let mut list = self.list.lock().unwrap();
        let id = list.last().map(|c| c.id + 1).unwrap_or(1);
        git(
            &self.root,
            &[
                "update-ref",
                &format!("refs/dxtutor/cp/{}/{id}", self.session),
                &commit,
            ],
            None,
        )?;
        let cp = Checkpoint {
            id,
            label: label.chars().take(80).collect(),
            created: crate::session::now(),
            commit,
        };
        list.push(cp.clone());
        Ok(cp)
    }

    /// The files as they are now, only to compare with ([`Checkpoints::turn_diff`]): a tree with no commit and no ref,
    /// for whoever never goes back to it (an ACP agent's turn, ADR-0010 A2e). git keeps loose objects for two weeks.
    pub fn mark(&self, label: &str) -> Result<Checkpoint, String> {
        let commit = self.worktree_tree()?;
        let mut list = self.list.lock().unwrap();
        let cp = Checkpoint {
            id: list.last().map(|c| c.id + 1).unwrap_or(1),
            label: label.chars().take(80).collect(),
            created: crate::session::now(),
            commit,
        };
        list.push(cp.clone());
        Ok(cp)
    }

    pub fn list(&self) -> Vec<Checkpoint> {
        self.list.lock().unwrap().clone()
    }

    /// RF-G07: os ficheiros que diferem entre o checkpoint `id` e a árvore de trabalho agora (o que
    /// `restore` repõe ou apaga), por caminho.
    pub fn changed_since(&self, id: u32) -> Result<Vec<String>, String> {
        let cp = self
            .list()
            .into_iter()
            .find(|c| c.id == id)
            .ok_or_else(|| format!("checkpoint {id} não existe"))?;
        let now = self.worktree_tree()?;
        let target = format!("{}^{{tree}}", cp.commit);
        let diff = git(
            &self.root,
            &[
                "diff",
                "--relative",
                "--name-only",
                "--no-renames",
                "-z",
                &target,
                &now,
            ],
            None,
        )?;
        let mut files: Vec<String> = diff
            .split('\0')
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();
        files.sort();
        Ok(files)
    }

    fn commit_of(&self, id: u32) -> Result<String, String> {
        self.list()
            .into_iter()
            .find(|c| c.id == id)
            .map(|c| c.commit)
            .ok_or_else(|| format!("checkpoint {id} não existe"))
    }

    /// Phase 3: what changed from the checkpoint `id` to the working tree now (the end of the turn that took it).
    /// `None` when nothing did.
    pub fn turn_diff(&self, id: u32) -> Result<Option<TurnDiff>, String> {
        let base = format!("{}^{{tree}}", self.commit_of(id)?);
        let tree = self.worktree_tree()?;
        let status = git(
            &self.root,
            &[
                "diff",
                "--relative",
                "--name-status",
                "--no-renames",
                "-z",
                &base,
                &tree,
            ],
            None,
        )?;
        let numstat = git(
            &self.root,
            &[
                "diff",
                "--relative",
                "--numstat",
                "--no-renames",
                "-z",
                &base,
                &tree,
            ],
            None,
        )?;
        let mut kinds = std::collections::HashMap::new();
        let mut parts = status.split('\0').filter(|x| !x.is_empty());
        while let (Some(k), Some(p)) = (parts.next(), parts.next()) {
            kinds.insert(p.to_string(), k.chars().next().unwrap_or('M').to_string());
        }
        // `--numstat -z`: «added\tremoved\tpath\0» («-» for a binary file)
        let mut files: Vec<FileStat> = numstat
            .split('\0')
            .filter(|x| !x.is_empty())
            .filter_map(|rec| {
                let mut f = rec.splitn(3, '\t');
                let (a, r, p) = (f.next()?, f.next()?, f.next()?);
                Some(FileStat {
                    path: p.to_string(),
                    status: kinds.get(p).cloned().unwrap_or_else(|| "M".into()),
                    added: a.parse().ok(),
                    removed: r.parse().ok(),
                })
            })
            .collect();
        if files.is_empty() {
            return Ok(None);
        }
        files.sort_by(|a, b| a.path.cmp(&b.path));
        let more = files.len().saturating_sub(MAX_DIFF_FILES);
        files.truncate(MAX_DIFF_FILES);
        Ok(Some(TurnDiff {
            checkpoint: id,
            tree,
            files,
            more,
        }))
    }

    /// Phase 3: one file of a turn's diff — the checkpoint `id` against the turn's `tree` ([`TurnDiff::tree`]).
    pub fn file_diff(&self, id: u32, tree: &str, path: &str) -> Result<FileDiff, String> {
        if !is_object_id(tree) {
            return Err(format!("«{tree}» não é a árvore de um turno"));
        }
        if git(&self.root, &["cat-file", "-t", tree], None)? != "tree" {
            return Err(format!("«{tree}» não é a árvore de um turno"));
        }
        if path.is_empty() || path.starts_with('/') || path.split('/').any(|s| s == "..") {
            return Err(format!("«{path}» não é um caminho do projecto"));
        }
        let base = format!("{}^{{tree}}", self.commit_of(id)?);
        let spec = format!(":(literal){path}");
        let mut patch = git(
            &self.root,
            &[
                "diff",
                "--relative",
                "--no-renames",
                "--no-color",
                "--no-ext-diff",
                "-U3",
                &base,
                tree,
                "--",
                &spec,
            ],
            None,
        )?;
        let binary = patch.lines().any(|l| l.starts_with("Binary files "));
        let mut truncated = false;
        if patch.len() > MAX_DIFF_BYTES {
            let mut cut = MAX_DIFF_BYTES;
            while !patch.is_char_boundary(cut) {
                cut -= 1;
            }
            patch.truncate(cut);
            truncated = true;
        }
        let side = |t: &str, truncated: &mut bool| -> Option<String> {
            if binary {
                return None;
            }
            // `./`: from the folder, which may be inside a bigger repository (as `--relative` above)
            let obj = format!("{t}:./{path}");
            let size: usize = git(&self.root, &["cat-file", "-s", &obj], None)
                .ok()?
                .parse()
                .ok()?;
            if size > MAX_DIFF_BYTES {
                *truncated = true;
                return None;
            }
            git_raw(&self.root, &["cat-file", "blob", &obj]).and_then(|b| String::from_utf8(b).ok())
        };
        let before = side(&base, &mut truncated);
        let after = side(tree, &mut truncated);
        Ok(FileDiff {
            patch,
            before,
            after,
            binary,
            truncated,
        })
    }

    /// Repõe os ficheiros como estavam no checkpoint `id`. Devolve um resumo.
    pub fn restore(&self, id: u32) -> Result<String, String> {
        let cp = self
            .list()
            .into_iter()
            .find(|c| c.id == id)
            .ok_or_else(|| format!("checkpoint {id} não existe"))?;
        let now = self.worktree_tree()?;
        let target = format!("{}^{{tree}}", cp.commit);
        // ficheiros que diferem entre o checkpoint e agora. `--relative`: os da pasta, pelo caminho nela — ela pode
        // estar dentro de um repositório maior, e um caminho contado do topo dele apagava outro ficheiro
        let diff = git(
            &self.root,
            &[
                "diff",
                "--relative",
                "--name-status",
                "--no-renames",
                "-z",
                &target,
                &now,
            ],
            None,
        )?;
        let mut parts = diff.split('\0').filter(|s| !s.is_empty());
        let (mut restore, mut delete) = (vec![], vec![]);
        while let (Some(status), Some(path)) = (parts.next(), parts.next()) {
            match status {
                "A" => delete.push(path.to_string()), // criado depois do checkpoint
                _ => restore.push(path.to_string()),  // modificado ou apagado depois
            }
        }
        for p in &delete {
            let abs = crate::sandbox::resolve(&self.root, p)?;
            let _ = std::fs::remove_file(abs);
        }
        if !restore.is_empty() {
            let tmp = crate::tools::unique_temp("dxtutor-rs", "index");
            let mut args = vec!["checkout-index", "-f", "--"];
            args.extend(restore.iter().map(String::as_str));
            let r = git(&self.root, &["read-tree", &target], Some(&tmp))
                .and_then(|_| git(&self.root, &args, Some(&tmp)));
            let _ = std::fs::remove_file(&tmp);
            r?;
        }
        Ok(format!(
            "ficheiros repostos para o checkpoint {id} («{}»): {} reposto(s), {} apagado(s)",
            cp.label,
            restore.len(),
            delete.len()
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let g = |args: &[&str]| {
            assert!(Command::new("git")
                .args(args)
                .current_dir(d.path())
                .output()
                .unwrap()
                .status
                .success())
        };
        g(&["init", "-q", "-b", "main"]);
        // Identidade local: o `snapshot` usa `git commit-tree`, que precisa dela, e uma
        // máquina sem `user.name`/`user.email` globais (o runner do CI) não a tem.
        g(&["config", "user.name", "t"]);
        g(&["config", "user.email", "t@t"]);
        std::fs::write(d.path().join("a.txt"), "um\n").unwrap();
        std::fs::write(d.path().join(".gitignore"), "target/\n").unwrap();
        g(&["add", "."]);
        g(&[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-qm",
            "init",
        ]);
        d
    }

    /// Sem identidade git utilizável o checkpoint funciona à mesma (usa a sua). A config
    /// local vazia sobrepõe-se à global de quem corre os testes e faz o git recusar um
    /// commit normal — o mesmo que numa máquina sem `user.name`/`user.email`.
    #[test]
    fn snapshot_works_without_a_git_identity() {
        let d = repo();
        let root = d.path();
        let g = |args: &[&str]| {
            assert!(Command::new("git")
                .args(args)
                .current_dir(root)
                .status()
                .unwrap()
                .success())
        };
        g(&["config", "user.name", ""]);
        g(&["config", "user.email", ""]);
        g(&["config", "user.useConfigOnly", "true"]);
        // confirma o cenário: um commit normal é recusado nesta config
        let plain = Command::new("git")
            .args(["commit", "--allow-empty", "-qm", "x"])
            .current_dir(root)
            .output()
            .unwrap();
        assert!(!plain.status.success());

        std::fs::write(root.join("a.txt"), "mudado\n").unwrap();
        let cps = Checkpoints::new(root, "sem-id").unwrap();
        let cp = cps.snapshot("sem identidade").unwrap();
        assert_eq!(cp.id, 1);
        let who = git(root, &["log", "-1", "--format=%an <%ae>", &cp.commit], None).unwrap();
        assert_eq!(who, "dxtutor checkpoint <dxtutor@localhost>");
        std::fs::write(root.join("a.txt"), "estragado\n").unwrap();
        cps.restore(1).unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("a.txt")).unwrap(),
            "mudado\n"
        );
    }

    #[test]
    fn not_a_repo_has_no_checkpoints() {
        let d = tempfile::tempdir().unwrap();
        assert!(Checkpoints::new(d.path(), "s").is_none());
    }

    #[test]
    fn rewind_restores_modified_deleted_and_removes_created_without_touching_the_index() {
        let d = repo();
        let root = d.path();
        std::fs::write(root.join("novo-antes.txt"), "por seguir mas existente\n").unwrap();
        let index_before = std::fs::read(root.join(".git/index")).unwrap();
        let cps = Checkpoints::new(root, "sess-1").unwrap();
        let cp = cps.snapshot("corrige a soma").unwrap();
        assert_eq!(cp.id, 1);

        // o "agente" mexe em tudo
        std::fs::write(root.join("a.txt"), "estragado\n").unwrap();
        std::fs::remove_file(root.join("novo-antes.txt")).unwrap();
        std::fs::write(root.join("criado-depois.rs"), "x").unwrap();
        std::fs::create_dir_all(root.join("target")).unwrap();
        std::fs::write(root.join("target/ignorado"), "build").unwrap();

        let msg = cps.restore(1).unwrap();
        assert!(msg.contains("2 reposto(s), 1 apagado(s)"), "{msg}");
        assert_eq!(std::fs::read_to_string(root.join("a.txt")).unwrap(), "um\n");
        assert_eq!(
            std::fs::read_to_string(root.join("novo-antes.txt")).unwrap(),
            "por seguir mas existente\n"
        );
        assert!(!root.join("criado-depois.rs").exists());
        assert!(
            root.join("target/ignorado").exists(),
            "ficheiros ignorados não são tocados"
        );
        assert_eq!(
            std::fs::read(root.join(".git/index")).unwrap(),
            index_before,
            "o index do utilizador fica intacto"
        );

        // ref oculta, sem ramo novo
        let refs = Command::new("git")
            .args(["for-each-ref", "--format=%(refname)"])
            .current_dir(root)
            .output()
            .unwrap();
        let refs = String::from_utf8_lossy(&refs.stdout);
        assert!(refs.contains("refs/dxtutor/cp/sess-1/1"));
        assert!(!refs.contains("refs/heads/dxtutor"));
        assert!(cps.restore(9).is_err());
        assert_eq!(cps.snapshot("outro").unwrap().id, 2);
    }

    /// RF-G07: what a stopped turn left changed since its checkpoint — modified, created and
    /// deleted files — and nothing once restored.
    #[test]
    fn the_files_changed_since_a_checkpoint() {
        let d = repo();
        let cps = Checkpoints::new(d.path(), "s1").unwrap();
        let cp = cps.snapshot("antes").unwrap();
        assert!(cps.changed_since(cp.id).unwrap().is_empty());
        std::fs::write(d.path().join("a.txt"), "dois\n").unwrap();
        std::fs::write(d.path().join("novo.txt"), "n\n").unwrap();
        std::fs::remove_file(d.path().join(".gitignore")).unwrap();
        let files = cps.changed_since(cp.id).unwrap();
        assert_eq!(files, [".gitignore", "a.txt", "novo.txt"]);
        cps.restore(cp.id).unwrap();
        assert!(cps.changed_since(cp.id).unwrap().is_empty());
        assert!(cps.changed_since(99).unwrap_err().contains("não existe"));
    }

    /// The folder open in the IDE may be inside a bigger repository: going back puts back and deletes the folder's
    /// files only, by their paths in the folder, and nothing outside it changes (nor the person's index).
    #[test]
    fn a_rewind_in_a_folder_inside_a_repository_stays_in_the_folder() {
        let d = repo();
        let sub = d.path().join("app");
        // `app/app/novo.txt`: the same name one level down, which a path from the top of the repository would hit
        std::fs::create_dir_all(sub.join("app")).unwrap();
        for (p, t) in [
            ("b.txt", "um\n"),
            ("apagado.txt", "x\n"),
            ("app/novo.txt", "meu\n"),
        ] {
            std::fs::write(sub.join(p), t).unwrap();
        }
        let cps = Checkpoints::new(&sub, "s1").unwrap();
        let cp = cps.snapshot("antes").unwrap();
        let index = git(d.path(), &["ls-files", "-s"], None).unwrap();
        std::fs::write(sub.join("b.txt"), "dois\n").unwrap();
        std::fs::write(sub.join("novo.txt"), "n\n").unwrap();
        std::fs::remove_file(sub.join("apagado.txt")).unwrap();
        std::fs::write(d.path().join("a.txt"), "fora\n").unwrap();
        std::fs::write(d.path().join("fora.txt"), "fora\n").unwrap();

        assert_eq!(
            cps.changed_since(cp.id).unwrap(),
            ["apagado.txt", "b.txt", "novo.txt"]
        );
        cps.restore(cp.id).unwrap();
        let read = |p: &Path| std::fs::read_to_string(p).ok();
        assert_eq!(read(&sub.join("b.txt")).as_deref(), Some("um\n"));
        assert_eq!(read(&sub.join("apagado.txt")).as_deref(), Some("x\n"));
        assert_eq!(read(&sub.join("novo.txt")), None);
        assert_eq!(read(&sub.join("app/novo.txt")).as_deref(), Some("meu\n"));
        assert_eq!(read(&d.path().join("a.txt")).as_deref(), Some("fora\n"));
        assert_eq!(read(&d.path().join("fora.txt")).as_deref(), Some("fora\n"));
        assert_eq!(git(d.path(), &["ls-files", "-s"], None).unwrap(), index);
        assert!(cps.changed_since(cp.id).unwrap().is_empty());
    }

    /// ADR-0010 A2e: a mark is compared like a checkpoint and leaves no ref behind.
    #[test]
    fn a_mark_gives_the_turns_diff_without_a_ref() {
        let d = repo();
        let cps = Checkpoints::new(d.path(), "acp-1").unwrap();
        let m = cps.mark("").unwrap();
        std::fs::write(d.path().join("a.txt"), "um\ndois\n").unwrap();
        let t = cps.turn_diff(m.id).unwrap().unwrap();
        assert_eq!((t.files.len(), t.files[0].added), (1, Some(1)));
        let f = cps.file_diff(m.id, &t.tree, "a.txt").unwrap();
        assert_eq!(f.before.as_deref(), Some("um\n"));
        assert_eq!(cps.mark("").unwrap().id, 2);
        let refs = git(d.path(), &["for-each-ref", "refs/dxtutor"], None).unwrap();
        assert_eq!(refs, "");
    }

    /// The folder open in the IDE may be inside a bigger repository: the paths are the folder's, and what changed
    /// outside it is not the turn's.
    #[test]
    fn a_folder_inside_a_repository_gives_its_own_paths() {
        let d = repo();
        let sub = d.path().join("app");
        std::fs::create_dir(&sub).unwrap();
        std::fs::write(sub.join("b.txt"), "um\n").unwrap();
        let cps = Checkpoints::new(&sub, "s1").unwrap();
        let m = cps.mark("").unwrap();
        std::fs::write(sub.join("b.txt"), "dois\n").unwrap();
        std::fs::write(d.path().join("a.txt"), "fora\n").unwrap();
        let t = cps.turn_diff(m.id).unwrap().unwrap();
        let paths: Vec<&str> = t.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, ["b.txt"]);
        let f = cps.file_diff(m.id, &t.tree, "b.txt").unwrap();
        assert!(f.patch.contains("+dois"), "{}", f.patch);
        assert_eq!(
            (f.before.as_deref(), f.after.as_deref()),
            (Some("um\n"), Some("dois\n"))
        );
    }

    /// Phase 3: the turn's diff is fixed when the turn ends — a later change does not move it.
    #[test]
    fn a_turns_diff_is_its_own_after_later_changes() {
        let d = repo();
        let cps = Checkpoints::new(d.path(), "s1").unwrap();
        let cp = cps.snapshot("antes").unwrap();
        assert_eq!(cps.turn_diff(cp.id).unwrap(), None);
        std::fs::write(d.path().join("a.txt"), "um\ndois\ntrês\n").unwrap();
        std::fs::write(d.path().join("novo.txt"), "n\n").unwrap();
        std::fs::write(d.path().join("img.bin"), [0u8, 1, 2, 0, 255]).unwrap();
        std::fs::remove_file(d.path().join(".gitignore")).unwrap();
        let t = cps.turn_diff(cp.id).unwrap().unwrap();
        let got: Vec<(&str, &str, Option<u32>, Option<u32>)> = t
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.status.as_str(), f.added, f.removed))
            .collect();
        assert_eq!(
            got,
            [
                (".gitignore", "D", Some(0), Some(1)),
                ("a.txt", "M", Some(2), Some(0)),
                ("img.bin", "A", None, None),
                ("novo.txt", "A", Some(1), Some(0)),
            ]
        );
        assert_eq!(t.more, 0);
        // a later turn changes a.txt again: the first turn's diff stays
        std::fs::write(d.path().join("a.txt"), "outro\n").unwrap();
        let f = cps.file_diff(cp.id, &t.tree, "a.txt").unwrap();
        assert_eq!(f.before.as_deref(), Some("um\n"));
        assert_eq!(f.after.as_deref(), Some("um\ndois\ntrês\n"));
        assert!(
            f.patch.contains("+dois") && f.patch.contains("+três") && !f.patch.contains("outro")
        );
        assert!(!f.binary && !f.truncated);
        let n = cps.file_diff(cp.id, &t.tree, "novo.txt").unwrap();
        assert_eq!((n.before, n.after.as_deref()), (None, Some("n\n")));
        let b = cps.file_diff(cp.id, &t.tree, "img.bin").unwrap();
        assert!(b.binary && b.after.is_none());
        // only a turn's tree, only a path of the project
        assert!(cps.file_diff(cp.id, "HEAD", "a.txt").is_err());
        assert!(cps.file_diff(cp.id, &t.tree, "../a.txt").is_err());
        let commit = cps.list()[0].commit.clone();
        assert!(cps
            .file_diff(cp.id, &commit, "a.txt")
            .unwrap_err()
            .contains("árvore"));
        assert!(cps.file_diff(9, &t.tree, "a.txt").is_err());
    }
}
