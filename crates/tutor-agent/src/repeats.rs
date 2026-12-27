//! Notices that the agent is going round in circles: the same call failing again and again inside one turn. Without
//! this the only brake is the 60 requests of a turn.
//!
//! - The same call (tool and input) that failed [`MAX_FAILURES`] times with nothing changed in between is refused
//!   before it runs, and before the person is asked again.
//! - The same call giving the same failure although things did change (edit, test, edit, test…) gets a note: the
//!   changes are not reaching the cause.
//! - When neither stops it, [`Repeats::stuck`] says so and the loop ends the turn ([`crate::TurnOutcome::Stuck`]).

use std::collections::HashMap;
use std::sync::OnceLock;

use serde_json::Value;

/// How many times the same call may fail, with nothing changed in between, before it is refused.
pub const MAX_FAILURES: u32 = 3;
/// How many refused repetitions end the turn.
const MAX_REFUSED: u32 = 2;
/// How many times the same call may give the same failure, whatever changed in between, before the turn ends.
const MAX_SAME_RESULT: u32 = 6;

#[derive(Default)]
pub struct Repeats {
    /// failures of a call since something last changed
    failed: HashMap<String, u32>,
    /// failures of a call with the same result, in the whole turn
    same: HashMap<(String, String), u32>,
    refused: u32,
    stuck: Option<(String, u32)>,
}

fn key(name: &str, input: &Value) -> String {
    format!("{name} {input}")
}

/// A result without what changes from run to run by itself: durations and thread or process numbers.
fn stable(content: &str) -> String {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(r"\b\d+(\.\d+)?\s?(ms|µs|us|ns|s|secs?|seconds?)\b|\(\d+\) panicked")
            .expect("a fixed pattern")
    })
    .replace_all(content, "#")
    .into_owned()
}

impl Repeats {
    /// Before a call runs (and before anybody is asked): `Some(refusal)` when it already failed too many times.
    pub fn refuse(&mut self, name: &str, input: &Value) -> Option<String> {
        let n = *self.failed.get(&key(name, input))?;
        if n < MAX_FAILURES {
            return None;
        }
        self.refused += 1;
        if self.refused >= MAX_REFUSED {
            self.stuck = Some((name.to_string(), n + self.refused));
        }
        Some(format!(
            "não corri esta chamada: `{name}` com este mesmo input já falhou {n} vezes neste turno e nada mudou \
             entretanto. Repeti-la dá o mesmo erro. Lê o erro, muda de abordagem, ou diz à pessoa o que te bloqueia."
        ))
    }

    /// After a call: `changed` = it may have changed something (it is not a read). The note to add to its result.
    pub fn observe(
        &mut self,
        name: &str,
        input: &Value,
        content: &str,
        is_error: bool,
        changed: bool,
    ) -> Option<String> {
        if !is_error {
            if changed {
                self.failed.clear();
            }
            return None;
        }
        let k = key(name, input);
        let n = {
            let n = self.failed.entry(k.clone()).or_default();
            *n += 1;
            *n
        };
        let same = {
            let s = self.same.entry((k, stable(content))).or_default();
            *s += 1;
            *s
        };
        if same >= MAX_SAME_RESULT {
            self.stuck = Some((name.to_string(), same));
        }
        if n == MAX_FAILURES {
            return Some(format!(
                "[harness] Esta mesma chamada já falhou {n} vezes sem nada mudar: a próxima igual não corre. Muda de \
                 abordagem."
            ));
        }
        (same >= MAX_FAILURES && n < MAX_FAILURES).then(|| {
            format!(
                "[harness] O mesmo erro pela {same}.ª vez, apesar do que alteraste: a causa não está onde tens mexido. \
                 Pára de ajustar, relê o erro e o código que o produz, e escolhe outra hipótese."
            )
        })
    }

    /// The tool the turn is stuck on and how many times it was tried.
    pub fn stuck(&self) -> Option<(String, u32)> {
        self.stuck.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_same_failing_call_is_refused_after_three_times_and_then_the_turn_is_stuck() {
        let mut r = Repeats::default();
        let i = json!({"command": "make"});
        for n in 1..=3 {
            assert_eq!(r.refuse("bash", &i), None);
            let note = r.observe("bash", &i, "boom", true, true);
            assert_eq!(note.is_some(), n == 3, "{note:?}");
        }
        assert!(r.refuse("bash", &i).unwrap().contains("3 vezes"));
        assert_eq!(
            r.stuck(),
            None,
            "one refusal: the model may still change course"
        );
        assert_eq!(r.refuse("bash", &json!({"command": "make -k"})), None);
        assert!(r.refuse("bash", &i).is_some());
        assert_eq!(r.stuck(), Some(("bash".into(), 5)));
    }

    #[test]
    fn a_change_in_between_lets_the_call_run_again() {
        let mut r = Repeats::default();
        let i = json!({});
        for _ in 0..3 {
            r.observe("run_tests", &i, "boom", true, true);
        }
        // a read changes nothing; an edit does
        r.observe("read", &json!({"path": "a"}), "x", false, false);
        assert!(r.refuse("run_tests", &i).is_some());
        r.observe("edit", &json!({"path": "a"}), "ok", false, true);
        assert_eq!(r.refuse("run_tests", &i), None);
    }

    #[test]
    fn edits_that_never_move_the_failure_are_noted_and_end_the_turn() {
        let mut r = Repeats::default();
        let i = json!({});
        for n in 1..=6u32 {
            let note = r.observe(
                "run_tests",
                &i,
                &format!("a::b FAILED; finished in 0.{n}s"),
                true,
                true,
            );
            assert_eq!(note.is_some(), n >= 3, "{n}: {note:?}");
            assert_eq!(r.stuck().is_some(), n == 6);
            r.observe("edit", &json!({"n": n}), "ok", false, true);
        }
        // failures that do move are progress
        let mut r = Repeats::default();
        for n in 1..=9 {
            let out = format!("{n} tests failed");
            assert_eq!(r.observe("run_tests", &i, &out, true, true), None);
            r.observe("edit", &json!({"n": n}), "ok", false, true);
        }
        assert_eq!(r.stuck(), None);
    }
}
