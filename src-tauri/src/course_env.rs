//! O ambiente dos cursos (ADR-0008, crate `tutor-course-env`) com o ambiente da shell de login: uma app aberta pelo
//! lançador não tem a PATH do utilizador, e é lá que o runtime de contentores se procura.

pub use tutor_course_env::*;

/// O runtime com que se prepara e avalia, ou o que falta à máquina, em palavras para o humano.
pub fn runtime() -> Result<Runtime, String> {
    let mut env = crate::shellenv::get().clone();
    // A escolha feita para este processo ganha à da shell de login.
    if let Ok(choice) = std::env::var(RUNTIME_ENV) {
        env.insert(RUNTIME_ENV.into(), choice);
    }
    tutor_course_env::runtime(&env)
}
