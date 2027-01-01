//! The language of what the backend says to the person (ADR-0023).
//!
//! What is said in the moment (an error, a notice, the reason of an approval) is written here in Rust, in a catalogue
//! per area made with [`texts!`]: each text is a function with its parameters, in English and in Portuguese side by
//! side. The language is one per process — the interface's, English until the page says otherwise ([`set`]). What is
//! kept (the activity of a Project) is stored as a code and its parameters, and said when it is read.

use std::cell::Cell;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Lang {
    #[default]
    En,
    PtAo,
}

impl Lang {
    /// The code [`Lang::from_ui`] reads back.
    pub fn code(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::PtAo => "ptAO",
        }
    }

    /// The page's code (`en`, `ptAO`); an unknown one is English, the default.
    pub fn from_ui(code: &str) -> Self {
        if code.trim().to_ascii_lowercase().starts_with("pt") {
            Lang::PtAo
        } else {
            Lang::En
        }
    }
}

static PORTUGUESE: AtomicBool = AtomicBool::new(false);
thread_local!(static FORCED: Cell<Option<Lang>> = const { Cell::new(None) });

/// The language to speak now.
pub fn current() -> Lang {
    FORCED
        .get()
        .unwrap_or(if PORTUGUESE.load(Ordering::Relaxed) {
            Lang::PtAo
        } else {
            Lang::En
        })
}

/// The interface's language, for the whole process.
pub fn set(lang: Lang) {
    PORTUGUESE.store(lang == Lang::PtAo, Ordering::Relaxed);
}

/// The variable that tells a program of ours, started in a container, which language to speak.
pub const LANG_ENV: &str = "DXTUTOR_LANG";

/// Runs `f` in `lang`, on this thread only (the tests run in parallel: they never touch the process's language).
pub fn with<T>(lang: Lang, f: impl FnOnce() -> T) -> T {
    struct Restore(Option<Lang>);
    impl Drop for Restore {
        fn drop(&mut self) {
            FORCED.set(self.0);
        }
    }
    let _restore = Restore(FORCED.replace(Some(lang)));
    f()
}

/// One text of a catalogue, as written: its name and the two templates.
pub type Entry = (&'static str, &'static str, &'static str);

/// Declares a catalogue: one function per text, and `ALL` with the templates for [`check`]. A text without one of the
/// languages, or with a parameter that does not exist, does not compile.
///
/// ```
/// mod text {
///     tutor_text::texts! {
///         missing(name) { en: "{name} does not exist", pt: "{name} não existe" }
///     }
/// }
/// assert_eq!(text::missing("a.rs"), "a.rs does not exist");
/// ```
#[macro_export]
macro_rules! texts {
    ($($(#[$m:meta])* $name:ident($($p:ident),*) { en: $en:literal, pt: $pt:literal $(,)? })+) => {
        $($(#[$m])* pub fn $name($($p: impl std::fmt::Display),*) -> String {
            match $crate::current() {
                $crate::Lang::En => format!($en),
                $crate::Lang::PtAo => format!($pt),
            }
        })+
        /// Every text of this catalogue.
        #[allow(dead_code)]
        pub const ALL: &[$crate::Entry] = &[$((stringify!($name), $en, $pt)),+];
    };
}

/// What is wrong in a catalogue: an empty text, parameters that differ between the languages, or Portuguese in the
/// English side. Each crate runs it over its catalogues in a test.
pub fn check(all: &[Entry]) -> Vec<String> {
    let mut bad = vec![];
    for (name, en, pt) in all {
        if en.trim().is_empty() || pt.trim().is_empty() {
            bad.push(format!("{name}: empty"));
        }
        if params(en) != params(pt) {
            bad.push(format!("{name}: the parameters differ"));
        }
        if looks_portuguese(en) {
            bad.push(format!("{name}: Portuguese in the English text"));
        }
    }
    bad
}

fn params(s: &str) -> Vec<String> {
    let s = s.replace("{{", "").replace("}}", ""); // the braces the text shows
    let mut v: Vec<String> = s
        .split('{')
        .skip(1)
        .filter_map(|x| x.split_once('}').map(|(p, _)| p.to_string()))
        .collect();
    v.sort_unstable();
    v
}

/// Does `s` read as Portuguese (an accent, «», or a word English does not have)? For the tests.
pub fn looks_portuguese(s: &str) -> bool {
    const WORDS: &[&str] = &[
        "para",
        "uma",
        "sem",
        "com",
        "ficheiro",
        "ficheiros",
        "pasta",
        "projecto",
        "modo",
        "fora",
        "corre",
        "apaga",
        "muda",
        "altera",
        "escreve",
        "regra",
        "pedido",
        "ler",
        "que",
    ];
    s.chars().any(|c| "ãõçáéíóúâêôàÃÕÇÁÉÍÓÚÂÊÔÀ«»".contains(c))
        || s.split(|c: char| !c.is_alphanumeric())
            .any(|w| WORDS.contains(&w.to_lowercase().as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    mod text {
        crate::texts! {
            gone(name) { en: "{name} is gone", pt: "{name} já não existe" }
            empty() { en: "nothing here", pt: "nada aqui" }
        }
    }

    #[test]
    fn english_until_the_page_says_otherwise() {
        assert_eq!(text::gone("a.rs"), "a.rs is gone");
        assert_eq!(text::empty(), "nothing here");
        with(Lang::PtAo, || {
            assert_eq!(text::gone("a.rs"), "a.rs já não existe");
            with(Lang::En, || assert_eq!(text::empty(), "nothing here"));
            assert_eq!(text::empty(), "nada aqui");
        });
        assert_eq!(current(), Lang::En);
        for (code, lang) in [
            ("en", Lang::En),
            ("ptAO", Lang::PtAo),
            ("pt", Lang::PtAo),
            ("", Lang::En),
            ("fr", Lang::En),
        ] {
            assert_eq!(Lang::from_ui(code), lang, "{code}");
        }
    }

    #[test]
    fn a_wrong_catalogue_is_said() {
        assert!(check(text::ALL).is_empty());
        assert!(check(&[(
            "j",
            "{x}: {{\"a\": \"<why>\"}}",
            "{x}: {{\"a\": \"<porquê>\"}}"
        )])
        .is_empty());
        let bad = check(&[
            ("a", "{x} gone", "{y} foi"),
            ("b", " ", "b"),
            ("c", "sem rede", "sem rede"),
        ]);
        assert_eq!(bad.len(), 3, "{bad:?}");
    }
}
