//! Teste integrado do Learning Track com um plugin de FRAMEWORK e um passo de PROJECTO.
//!
//! Corre de fora do crate, contra a fachada Tauri-free `study::*` que os comandos
//! `list_courses`/`get_course`/`submit_step` atravessam, com o registo de plugins REAL: o
//! plugin-fixture (`crates/tutor-plugins/tests/fixtures/framework-project`, nunca publicado) é
//! instalado numa pasta temporária (`DXTUTOR_PLUGINS_DIR`, posta antes de qualquer chamada —
//! cada ficheiro de `tests/` é um processo próprio). Sem `.devcontainer/`, não se avalia (ADR-0008).

use std::path::Path;

use dxtutor_ide_lib::study;
use tutor_core::CourseCategory;

#[test]
fn a_framework_plugin_is_listed_loaded_and_not_graded_without_a_devcontainer() {
    let plugins = tempfile::tempdir().unwrap();
    std::env::set_var("DXTUTOR_PLUGINS_DIR", plugins.path());
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../crates/tutor-plugins/tests/fixtures/framework-project");
    let store = tutor_plugins::Store::open_default().unwrap();
    assert_eq!(store.root(), plugins.path());
    store
        .install(
            &tutor_plugins::Source::LocalDir(fixture),
            env!("CARGO_PKG_VERSION"),
            &[],
        )
        .expect("install the fixture");

    // list_courses: aparece com a categoria e o subject; get_course(language) continua a dar o
    // curso de Python, e get_course(language, subject) o do framework.
    let all = study::courses();
    let fw = all
        .iter()
        .find(|c| c.id == "minishop-fixture")
        .expect("listed");
    assert_eq!(
        (fw.category, fw.subject.as_str()),
        (CourseCategory::Framework, "minishop")
    );
    // Só o curso de framework está instalado: não há «curso de Python» (nenhum vem com a app, ADR-0008).
    assert!(study::course("python").is_err());
    assert_eq!(
        study::course_for("python", Some("minishop")).unwrap().id,
        "minishop-fixture"
    );

    // submit_step: o plugin-fixture não tem `.devcontainer/`, por isso não se avalia na IDE — o erro diz o que
    // fazer, antes de lançar o que quer que seja.
    let project = fw.step("msf-p1-cart").unwrap().project.clone().unwrap();
    let err = study::grade_step(
        "msf-p1-cart",
        Some("python"),
        study::Submission::Files(&project.solution),
    )
    .unwrap_err();
    assert_eq!(
        err,
        study::StudyError::NeedsUpdate("minishop-fixture".into())
    );
    assert!(
        err.to_string().starts_with(study::COURSE_NEEDS_UPDATE),
        "{err}"
    );
}
