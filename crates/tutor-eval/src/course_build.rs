//! O que o `[build]` de um curso muda numa avaliação (ADR-0008): o tempo limite de cada compilação e, no contentor do
//! curso, as dependências que a imagem já compilou (`crate::seed`).
//!
//! As dependências de um curso instalam-se na imagem do seu devcontainer (`tutor_core::Course::dependencies_in_image`):
//! a avaliação nunca vai à rede e nunca prepara nada. Até à F4c havia aqui uma cache preparada na máquina
//! (`course_cache`: um `CARGO_HOME`, um venv, imagens e um cluster kind só do curso), que saiu com o caminho antigo.

use std::path::Path;
use std::time::Duration;

use anyhow::{Context, Result};
use tutor_core::BuildEnv;

use crate::runner::CARGO_TIMEOUT;

/// O tempo omisso de uma avaliação do Odoo (instalar os módulos e correr os testes).
pub(crate) const ODOO_TIMEOUT: Duration = Duration::from_secs(300);

/// O tempo limite de cada avaliação de um curso: o seu `timeout_secs` (dentro dos limites) ou `default`.
pub(crate) fn course_timeout(build: &BuildEnv, default: Duration) -> Duration {
    match build.timeout_secs {
        0 => default,
        s => Duration::from_secs(s.clamp(
            tutor_core::build::MIN_TIMEOUT_SECS,
            tutor_core::build::MAX_TIMEOUT_SECS,
        )),
    }
}

/// Como o cargo corre para avaliar um passo: o tempo limite do curso.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CargoEnv {
    pub(crate) timeout: Duration,
}

impl CargoEnv {
    /// No contentor de um curso com as dependências compiladas (`crate::seed`), põe na pasta da avaliação o
    /// `Cargo.lock` e o `target` da imagem — só para um passo que as usa, e sem substituir o `Cargo.lock` que a árvore
    /// do aluno já traga.
    pub(crate) fn seed_lock(&self, root: &Path) -> Result<()> {
        if let Some(seed) = crate::seed::dir(crate::seed::CARGO_SEED_ENV) {
            let manifest = std::fs::read_to_string(root.join("Cargo.toml")).unwrap_or_default();
            if manifest.contains("dependencies]") {
                seed_from(&seed, root)?;
            }
        }
        Ok(())
    }
}

/// Põe em `root` o `Cargo.lock` e o `target` da imagem do curso.
fn seed_from(seed: &Path, root: &Path) -> Result<()> {
    let lock = root.join("Cargo.lock");
    if !lock.exists() && seed.join("Cargo.lock").is_file() {
        std::fs::copy(seed.join("Cargo.lock"), lock).context("copy the image's Cargo.lock")?;
    }
    if seed.join("target").is_dir() {
        crate::seed::link_tree(&seed.join("target"), &root.join("target"))?;
    }
    Ok(())
}

/// O ambiente do cargo de um passo.
pub(crate) fn cargo_env(build: &BuildEnv) -> CargoEnv {
    CargoEnv {
        timeout: course_timeout(build, CARGO_TIMEOUT),
    }
}

/// O tempo limite de um passo de um descritor (Python, TypeScript…): o do curso, ou `None` para o do descritor.
pub(crate) fn descriptor_timeout(build: &BuildEnv) -> Option<Duration> {
    (build.timeout_secs != 0).then(|| course_timeout(build, Duration::ZERO))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_course_timeout_is_clamped_and_zero_means_the_default() {
        let mut b = BuildEnv::default();
        assert_eq!(cargo_env(&b).timeout, CARGO_TIMEOUT);
        assert_eq!(descriptor_timeout(&b), None);
        b.timeout_secs = 1;
        assert_eq!(
            course_timeout(&b, CARGO_TIMEOUT),
            Duration::from_secs(tutor_core::build::MIN_TIMEOUT_SECS)
        );
        b.timeout_secs = u64::MAX;
        assert_eq!(
            descriptor_timeout(&b),
            Some(Duration::from_secs(tutor_core::build::MAX_TIMEOUT_SECS))
        );
    }
}
