//! As dependências já compiladas na imagem de um curso (ADR-0008, F3c).
//!
//! Na avaliação a raiz do contentor é só de leitura, não há rede e o `/tmp` é pequeno: recompilar o SQLite em cada passo
//! não cabe no tempo nem na memória. A imagem traz o que o `cargo`/`go` já compilaram e diz onde numa variável; a
//! avaliação põe na sua pasta uma árvore de LIGAÇÕES para esses ficheiros. O que o compilador escreve de novo fica na
//! pasta da avaliação; o que a imagem traz nunca muda. Fora do contentor as variáveis não existem e nada acontece.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};

/// A pasta com `Cargo.lock` e `target/` (um `cargo build`/`test` das dependências do curso).
pub const CARGO_SEED_ENV: &str = "DXTUTOR_CARGO_SEED";
/// A pasta que é a cache de compilação do Go (`GOCACHE`).
pub const GO_SEED_ENV: &str = "DXTUTOR_GO_SEED";

/// A pasta que a variável `key` diz, se existe.
pub(crate) fn dir(key: &str) -> Option<PathBuf> {
    std::env::var_os(key)
        .map(PathBuf::from)
        .filter(|d| d.is_dir())
}

/// O que nunca se liga: os cadeados e o estado do cargo (`.cargo-lock`, `.cargo-build-lock`, `.rustc_info.json`) e o
/// registo de limpeza do Go escrevem-se no sítio, e a compilação incremental é do pacote de quem preparou a imagem.
fn skipped(name: &str) -> bool {
    name.starts_with(".cargo-") || matches!(name, ".rustc_info.json" | "trim.txt" | "incremental")
}

/// Uma árvore em `to` com as pastas de `from` e, em vez de cada ficheiro, uma ligação para ele. O que já existe em `to`
/// fica como está.
pub(crate) fn link_tree(from: &Path, to: &Path) -> Result<()> {
    std::fs::create_dir_all(to).with_context(|| format!("create {}", to.display()))?;
    for entry in std::fs::read_dir(from).with_context(|| format!("read {}", from.display()))? {
        let entry = entry?;
        let name = entry.file_name();
        if name.to_str().is_some_and(skipped) {
            continue;
        }
        let dest = to.join(&name);
        if entry.file_type()?.is_dir() {
            link_tree(&entry.path(), &dest)?;
        } else if dest.symlink_metadata().is_err() {
            link(&entry.path(), &dest).with_context(|| format!("link {}", dest.display()))?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn link(from: &Path, to: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(from, to)
}

#[cfg(not(unix))]
fn link(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::copy(from, to).map(|_| ())
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn the_seed_is_linked_and_never_changes() {
        let tmp = tempfile::tempdir().unwrap();
        let (from, to) = (tmp.path().join("seed"), tmp.path().join("work"));
        std::fs::create_dir_all(from.join("debug/deps")).unwrap();
        std::fs::create_dir_all(from.join("debug/incremental/x")).unwrap();
        for f in [
            "debug/deps/libdep.rlib",
            "debug/.cargo-lock",
            "debug/.cargo-build-lock",
            "trim.txt",
        ] {
            std::fs::write(from.join(f), "seed").unwrap();
        }
        std::fs::create_dir_all(to.join("debug/deps")).unwrap();
        std::fs::write(to.join("debug/deps/mine"), "mine").unwrap();
        link_tree(&from, &to).unwrap();
        link_tree(&from, &to).unwrap(); // again: nothing to do

        let dep = to.join("debug/deps/libdep.rlib");
        assert!(dep.symlink_metadata().unwrap().file_type().is_symlink());
        assert_eq!(std::fs::read_to_string(&dep).unwrap(), "seed");
        assert!(!to.join("debug/.cargo-lock").exists());
        assert!(!to.join("debug/.cargo-build-lock").exists());
        assert!(!to.join("trim.txt").exists());
        assert!(!to.join("debug/incremental").exists());
        // The compiler replaces a file by removing it first: the seed keeps its own.
        std::fs::remove_file(&dep).unwrap();
        std::fs::write(&dep, "new").unwrap();
        assert_eq!(
            std::fs::read_to_string(from.join("debug/deps/libdep.rlib")).unwrap(),
            "seed"
        );
        assert_eq!(
            std::fs::read_to_string(to.join("debug/deps/mine")).unwrap(),
            "mine"
        );
    }
}
