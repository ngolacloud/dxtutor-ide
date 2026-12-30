//! O programa de uma lição do curso de Odoo (ADR-0019 K10): um só texto com os ficheiros de um módulo. PURO.
//!
//! ```text
//! from odoo import fields, models
//!
//! class Dish(models.Model):
//!     _name = "cantina.dish"
//!     …
//!
//! ### views/dish.xml
//! <odoo>…</odoo>
//!
//! ### try.py
//! print(env["cantina.dish"].create({"name": "Funge"}).name)
//!
//! ### $ odoo 20.0
//! ```
//!
//! - O módulo chama-se sempre [`MODULE`]. O que vem antes do primeiro `### ` é um ficheiro dele: o `__manifest__.py` se
//!   começa por `{`, o `views.xml` se começa por `<`, o `models.py` nos outros casos. `### <caminho>` começa outro.
//! - [`TRY_FILE`] não é do módulo: corre depois de instalado, na consola do Odoo (`odoo shell`), com o `env`. O que ele
//!   escreve é a saída do programa.
//! - Só com o que a lição quer mostrar: o `__manifest__.py` e os `__init__.py` que faltarem escreve-os o dxtutor
//!   ([`Program::module`]), com os dados pela ordem do texto.
//! - `### $ odoo <série>` escolhe a versão; com várias, corre em cada uma. Sem nenhuma, [`DEFAULT_SERIES`].

use std::collections::{BTreeMap, BTreeSet};

use crate::lesson::Block;
use crate::podlesson::{sections, words};

/// O nome do módulo de todas as lições.
pub const MODULE: &str = "cantina";
/// O programa que corre na consola do Odoo, depois de instalado o módulo.
pub const TRY_FILE: &str = "try.py";
/// A versão de um programa que não diz nenhuma.
pub const DEFAULT_SERIES: &str = "19.0";

const MANIFEST: &str = "__manifest__.py";
const INIT: &str = "__init__.py";
/// O nome provisório do que vem antes do primeiro `### `.
const FIRST: &str = "first";

/// Um programa já lido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    /// Os ficheiros do módulo (caminho dentro dele → conteúdo), já com o manifesto e os `__init__.py`.
    pub module: BTreeMap<String, String>,
    /// O `__manifest__.py` é da lição, e não do dxtutor.
    pub own_manifest: bool,
    /// O que corre na consola do Odoo.
    pub script: Option<String>,
    /// As versões do Odoo, pela ordem escrita.
    pub series: Vec<String>,
}

impl Program {
    /// O módulo traz testes, que correm com a instalação.
    pub fn has_tests(&self) -> bool {
        self.module.keys().any(|f| f.starts_with("tests/test_"))
    }
}

/// Lições destas: as do curso de Odoo.
pub fn applies(course: &crate::Course) -> bool {
    crate::toolcheck::odoo_language(&course.language)
}

/// Lê o programa `text`. `prepared` são as versões que a imagem do curso traz (vazio: não se sabe).
pub fn parse(text: &str, prepared: &[String]) -> Result<Program, String> {
    let (mut files, lines) = sections(text, FIRST, "odoo")?;
    let first = files.remove(FIRST).unwrap_or_default();
    // A ordem do texto é a ordem dos dados no manifesto (o `BTreeMap` perdia-a).
    let mut order: Vec<String> = Vec::new();
    if !first.trim().is_empty() {
        let name = match first.trim_start().chars().next() {
            Some('{') => MANIFEST,
            Some('<') => "views.xml",
            _ => "models.py",
        };
        if files.insert(name.into(), first).is_some() {
            return Err(format!(
                "`{name}` is written twice: the text before the first `### ` line gets that name"
            ));
        }
        order.push(name.into());
    }
    order.extend(
        text.lines()
            .filter_map(|l| l.strip_prefix("### "))
            .map(|l| l.trim().to_string())
            .filter(|l| files.contains_key(l)),
    );
    let script = files.remove(TRY_FILE);
    if script.as_ref().is_some_and(|s| s.trim().is_empty()) {
        return Err(format!("`{TRY_FILE}` is empty"));
    }
    if files.is_empty() && script.is_none() {
        return Err("the program has no files".into());
    }
    let mut series: Vec<String> = Vec::new();
    for (at, shown) in lines {
        let argv = words(&shown).map_err(|e| format!("{at}: {e}"))?;
        let v = match argv.as_slice() {
            [odoo, v] if odoo == "odoo" && crate::odootest::series_ok(v) => v,
            _ => {
                return Err(format!(
                    "{at}: `{shown}` does not run here: only `odoo <version>`, such as `odoo {DEFAULT_SERIES}`"
                ))
            }
        };
        if !prepared.is_empty() && !prepared.contains(v) {
            return Err(format!(
                "{at}: the course has no Odoo {v} (it has {})",
                prepared.join(", ")
            ));
        }
        if series.contains(v) {
            return Err(format!("{at}: Odoo {v} is written twice"));
        }
        series.push(v.clone());
    }
    if series.is_empty() {
        series.push(DEFAULT_SERIES.into());
    }
    let own_manifest = files.contains_key(MANIFEST);
    complete(&mut files, &order);
    Ok(Program {
        own_manifest,
        module: files,
        script,
        series,
    })
}

/// Escreve o manifesto e os `__init__.py` que faltam.
fn complete(files: &mut BTreeMap<String, String>, order: &[String]) {
    if !files.contains_key(MANIFEST) {
        let data: Vec<String> = order
            .iter()
            .filter(|f| f.ends_with(".xml") || f.ends_with(".csv"))
            .map(|f| format!("'{f}'"))
            .collect();
        files.insert(
            MANIFEST.into(),
            format!(
                "{{\n    'name': 'Cantina',\n    'author': 'dxtutor',\n    'license': 'LGPL-3',\n    'depends': ['base'],\n    'data': [{}],\n}}\n",
                data.join(", ")
            ),
        );
    }
    // As pastas com Python e as que as contêm; a raiz (`""`) é sempre um pacote.
    let mut folders: BTreeSet<String> = BTreeSet::from([String::new()]);
    for f in files.keys().filter(|f| f.ends_with(".py")) {
        let mut at = f.as_str();
        while let Some((up, _)) = at.rsplit_once('/') {
            folders.insert(up.to_string());
            at = up;
        }
    }
    for folder in &folders {
        let inside = |name: &str| match folder.as_str() {
            "" => name.to_string(),
            f => format!("{f}/{name}"),
        };
        if files.contains_key(&inside(INIT)) {
            continue;
        }
        let modules = files
            .keys()
            .filter_map(|f| f.strip_prefix(&inside("")))
            .filter(|f| !f.contains('/') && *f != MANIFEST)
            .filter_map(|f| f.strip_suffix(".py"))
            .map(str::to_string);
        // O Odoo encontra os testes sozinho: importá-los aqui carregava-os com o módulo.
        let packages = folders
            .iter()
            .filter(|f| !f.is_empty() && *f != "tests")
            .filter_map(|f| f.strip_prefix(&inside("")))
            .filter(|f| !f.is_empty() && !f.contains('/'))
            .map(str::to_string);
        let names: BTreeSet<String> = modules.chain(packages).collect();
        let text: String = names
            .iter()
            .map(|n| format!("from . import {n}\n"))
            .collect();
        files.insert(inside(INIT), text);
    }
}

/// Os programas da lição de `step` que não se conseguem ler (vazio = nenhum). O de um bloco `fail` pode ser um deles, de
/// propósito: só o corrigido conta.
pub fn problems(course: &crate::Course, step: &crate::Step) -> Vec<String> {
    let prepared = prepared(&course.build.dependencies);
    step.lesson
        .iter()
        .filter_map(|b| {
            let code = match b {
                Block::Run { code, .. } | Block::Trace { code, .. } => code,
                Block::Fail { fixed, .. } if !fixed.is_empty() => fixed,
                _ => return None,
            };
            let why = parse(code, &prepared).err()?;
            Some(format!("block `{}`: {why}", b.id()))
        })
        .collect()
}

/// As versões do Odoo das imagens de um curso (`docker.io/library/odoo:19.0-…` → `19.0`).
pub fn prepared(dependencies: &[String]) -> Vec<String> {
    dependencies
        .iter()
        .filter_map(|d| {
            let tag = d
                .strip_prefix(crate::odootest::ODOO_REPO)?
                .strip_prefix(':')?;
            let v = tag.split(['-', '@']).next()?;
            crate::odootest::series_ok(v).then(|| v.to_string())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const MODEL: &str =
        "from odoo import models\n\nclass Dish(models.Model):\n    _name = 'cantina.dish'\n";

    fn read(text: &str) -> Program {
        parse(text, &["18.0".into(), "19.0".into(), "20.0".into()]).unwrap()
    }

    #[test]
    fn one_model_is_a_whole_module() {
        let p = read(MODEL);
        assert_eq!(p.series, ["19.0"]);
        assert_eq!(p.script, None);
        assert!(!p.has_tests());
        assert_eq!(
            p.module.keys().collect::<Vec<_>>(),
            ["__init__.py", "__manifest__.py", "models.py"]
        );
        assert_eq!(p.module["__init__.py"], "from . import models\n");
        assert!(p.module["__manifest__.py"].contains("'data': []"));
    }

    #[test]
    fn data_files_enter_the_manifest_in_the_order_of_the_text() {
        let p = read(&format!(
            "{MODEL}### views/dish.xml\n<odoo/>\n### security/ir.model.access.csv\nid,name\n### try.py\nprint(1)\n### $ odoo 18.0\n### $ odoo 20.0\n"
        ));
        assert!(p.module["__manifest__.py"]
            .contains("'data': ['views/dish.xml', 'security/ir.model.access.csv']"));
        assert_eq!(p.script.as_deref().map(str::trim), Some("print(1)"));
        assert!(!p.module.contains_key(TRY_FILE));
        assert_eq!(p.series, ["18.0", "20.0"]);
    }

    #[test]
    fn the_first_file_is_named_by_what_it_holds() {
        assert!(read("<odoo/>\n").module.contains_key("views.xml"));
        let p = read("{'name': 'Mine', 'depends': ['base']}\n");
        assert_eq!(
            p.module["__manifest__.py"].trim(),
            "{'name': 'Mine', 'depends': ['base']}"
        );
    }

    #[test]
    fn packages_are_imported_except_the_tests() {
        let p = read(
            "### models/dish.py\nx = 1\n### models/order.py\nx = 1\n### tests/test_dish.py\nx = 1\n",
        );
        assert!(p.has_tests());
        assert_eq!(p.module["__init__.py"], "from . import models\n");
        assert_eq!(
            p.module["models/__init__.py"],
            "from . import dish\nfrom . import order\n"
        );
        assert_eq!(p.module["tests/__init__.py"], "from . import test_dish\n");
        // Um `__init__.py` escrito na lição fica como está: esquecer um import também se ensina.
        let p = read("### __init__.py\n# nothing\n### models/dish.py\nx = 1\n");
        assert_eq!(p.module["__init__.py"].trim(), "# nothing");
    }

    #[test]
    fn a_console_program_needs_no_file_of_a_module() {
        let p = read("### try.py\nprint(env.user.name)\n");
        assert!(p.script.is_some());
        assert_eq!(p.module.len(), 2);
    }

    #[test]
    fn what_cannot_run_says_why() {
        let no = |text: &str, why: &str| {
            let e = parse(text, &["19.0".into()]).unwrap_err();
            assert!(e.contains(why), "{e}");
        };
        no("", "no files");
        no("### try.py\n\n", "is empty");
        no(
            "x = 1\n### $ odoo shell\n",
            "line 2: `odoo shell` does not run here",
        );
        no("x = 1\n### $ rm -rf /\n", "does not run here");
        no("x = 1\n### $ odoo 20.0\n", "no Odoo 20.0 (it has 19.0)");
        no("x = 1\n### $ odoo 19.0\n### $ odoo 19.0\n", "written twice");
        no(
            "x = 1\n### models.py\nx = 2\n",
            "`models.py` is written twice",
        );
        no("x = 1\n### ../out.py\nx = 2\n", "not a file name");
    }

    #[test]
    fn the_versions_come_from_the_images_of_the_course() {
        let d = [
            "docker.io/library/odoo:18.0-20261124@sha256:aa".to_string(),
            "docker.io/library/postgres:17.12@sha256:bb".to_string(),
            "docker.io/library/odoo:20.0-20261123@sha256:cc".to_string(),
        ];
        assert_eq!(prepared(&d), ["18.0", "20.0"]);
    }
}
