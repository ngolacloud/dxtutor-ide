//! ADR-0024 N3: is the request a small program or a product? Small: one requirement, built in the same turn. Product: the
//! phases, from the specification. Not sure: the person is asked. The light model says it in the same call that names the
//! folder ([`super::intent_with`]); this is the rule for when it does not. It only chooses where to start: no gate is
//! skipped by it.

use serde::Serialize;
use tutor_text::Lang;

use super::{fold, text};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Size {
    Small,
    Product,
    Unsure,
}

impl Size {
    pub fn read(s: &str) -> Option<Self> {
        match s.trim().to_lowercase().as_str() {
            "small" => Some(Self::Small),
            "product" => Some(Self::Product),
            "unsure" => Some(Self::Unsure),
            _ => None,
        }
    }
}

/// The longest reason shown.
const REASON_MAX: usize = 160;

/// A model's reason as the card shows it: one line, short, no full stop at the end.
pub fn reason(s: &str) -> String {
    let line = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let short: String = line.chars().take(REASON_MAX).collect();
    short.trim_end_matches(['.', ' ']).to_string()
}

/// The terms of a list of the catalogue, in both languages: a person may write in either, whatever the interface speaks.
fn terms(list: fn() -> String) -> Vec<String> {
    [Lang::En, Lang::PtAo]
        .into_iter()
        .flat_map(|l| {
            let all = tutor_text::with(l, list);
            all.split(", ").map(str::to_string).collect::<Vec<_>>()
        })
        .collect()
}

/// A sentence ends here: a «without» before it says nothing about what comes after.
const STOP: &str = "|";

fn words(request: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    for c in request.chars().flat_map(char::to_lowercase).map(fold) {
        if c.is_ascii_alphanumeric() {
            out.last_mut().expect("never empty").push(c);
        } else {
            if matches!(c, '.' | ';' | '\n' | '!' | '?') {
                out.push(STOP.into());
            }
            out.push(String::new());
        }
    }
    out.retain(|w| !w.is_empty());
    out
}

fn is(word: &str, term: &str) -> bool {
    match term.strip_suffix('*') {
        Some(start) => word.starts_with(start),
        None => word == term,
    }
}

/// Is what starts at `at` said not to be there («sem contas nem base de dados», «without accounts or a database»)?
fn denied(words: &[String], at: usize, english: bool) -> bool {
    // the Portuguese «no» is «in the»
    if english && at > 0 && words[at - 1] == "no" {
        return true;
    }
    for w in words[..at].iter().rev().take(4) {
        match w.as_str() {
            "sem" | "nem" | "without" => return true,
            STOP | "com" | "with" | "mas" | "but" => return false,
            _ => {}
        }
    }
    false
}

/// The size by the request's own words, and why, in the interface's language.
pub fn guess(request: &str) -> (Size, String) {
    let words = words(request);
    let english = words
        .iter()
        .any(|w| ["the", "and", "with", "that", "for", "an"].contains(&w.as_str()));
    let has = |list: fn() -> String| {
        terms(list).iter().any(|t| {
            let term: Vec<&str> = t.split(' ').collect();
            words.windows(term.len()).enumerate().any(|(at, w)| {
                w.iter().zip(&term).all(|(w, t)| is(w, t)) && !denied(&words, at, english)
            })
        })
    };
    let areas = has(text::terms_areas);
    let found: Vec<String> = [
        (has(text::terms_accounts), text::accounts as fn() -> String),
        (has(text::terms_data), text::data),
        (has(text::terms_services), text::services),
        (areas, text::areas),
    ]
    .into_iter()
    .filter(|(there, _)| *there)
    .map(|(_, name)| name())
    .collect();
    let what = found.join(", ");
    match (has(text::terms_small), found.len()) {
        (true, 0) => (Size::Small, text::one_thing()),
        (true, _) => (Size::Unsure, text::small_but(what)),
        (false, 0) => (Size::Unsure, text::not_said()),
        (false, n) if n > 1 || areas => (Size::Product, text::it_has(what)),
        (false, _) => (Size::Unsure, text::it_has(what)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_in_both_languages_get_their_size_without_a_model() {
        use Size::*;
        for (size, request) in [
            (Small, "cria um CLI em Rust que verifica domínios DNS"),
            (Small, "um script que conta as palavras de um ficheiro"),
            (Small, "faz uma calculadora simples de IVA"),
            (Small, "um programa pequeno, sem contas nem base de dados"),
            (Small, "Build a CLI that renames photos by date"),
            (Small, "a small converter from CSV to JSON"),
            (Small, "a simple timer without accounts or a database"),
            (Small, "a simple timer with no login"),
            (Product, "cria uma loja online"),
            (Product, "um sistema de gestão para a clínica"),
            (Product, "uma app com utilizadores e pagamentos"),
            (
                Product,
                "uma API com papéis que guarda os dados em Postgres",
            ),
            (Product, "Build a marketplace for local farmers"),
            (Product, "an app with user accounts and a database"),
            (Product, "an API with roles and Stripe payments"),
            (Unsure, "cria um projecto novo para gerir stocks"),
            (Unsure, "um CLI com login e base de dados"),
            (Unsure, "uma API com contas"),
            (Unsure, "quero uma app de notas"),
            (Unsure, "create a web app for recipes"),
            (Unsure, "a small app with accounts and payments"),
        ] {
            assert_eq!(guess(request).0, size, "{request}");
        }
        // a «without» does not reach the next sentence, nor past a «with»; the Portuguese «no» denies nothing
        assert_eq!(
            guess("uma app sem anúncios, com contas e pagamentos").0,
            Product
        );
        assert_eq!(
            guess("An app without ads. Accounts and payments.").0,
            Product
        );
        assert_eq!(guess("utilizadores, e tudo no postgres").0, Product);
    }

    /// The three projects of the eval start where the ADR says.
    #[test]
    fn the_projects_of_the_eval_get_the_size_they_are_for() {
        let tasks = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../evals/tasks");
        for (id, size) in [
            ("project-cli-worklog", Size::Small),
            ("project-api-rooms", Size::Product),
            ("project-api-rooms-vague", Size::Product),
        ] {
            let t = std::fs::read_to_string(tasks.join(id).join("task.json")).unwrap();
            let t: serde_json::Value = serde_json::from_str(&t).unwrap();
            let (got, why) = guess(t["prompt"].as_str().unwrap());
            assert_eq!(got, size, "{id}: {why}");
        }
    }

    #[test]
    fn the_reason_says_what_was_found_in_the_language_of_the_interface() {
        let ask = "uma app com utilizadores e pagamentos";
        let said = |l| tutor_text::with(l, || guess(ask).1);
        assert_eq!(said(Lang::En), "it has accounts or roles, outside services");
        assert_eq!(said(Lang::PtAo), "tem contas ou papéis, serviços de fora");
        assert_eq!(
            reason("  Has accounts.\nAnd roles. "),
            "Has accounts. And roles"
        );
        assert_eq!(reason(&"x".repeat(900)).len(), REASON_MAX);
    }
}
