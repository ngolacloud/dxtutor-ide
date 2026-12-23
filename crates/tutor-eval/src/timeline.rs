//! The threads of a traced program over time (ADR-0018 G9c, VIZ-04): one lane per thread, each with the lines it was
//! on and for how long.
//!
//! Everything comes from what the tracers measured at each step — the clock and, where the system gives it, the CPU
//! time of that thread. A stretch where the clock ran and the thread's CPU did not is a stretch in which it was not
//! running: it waited (a lock, another thread, I/O, a sleep) or had no CPU. Which of them it was is not guessed, and
//! nothing is said about deadlocks: a line that had not finished when the trace was stopped is marked so.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::tracer::TraceStep;

/// Below this the CPU clock of a thread is too coarse to tell (Linux updates it at each scheduler tick).
const IDLE_MIN_US: u64 = 5_000;
/// Neighbouring spans shorter than this share of the whole are drawn as one.
const TINY: u64 = 500;

/// When a step happened, and in which thread.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Mark {
    #[serde(default)]
    pub thread: u32,
    /// since the program started, in microseconds
    #[serde(default)]
    pub t_us: u64,
    /// CPU time of the thread until then; `None` where the system does not give it
    #[serde(default)]
    pub cpu_us: Option<u64>,
    /// the step comes BEFORE its line runs (`false`: right after it)
    #[serde(default)]
    pub before: bool,
}

/// A thread as the tracer saw it. Without `end` it was still there when the trace stopped.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct ThreadSeen {
    pub id: u32,
    pub name: String,
    #[serde(default)]
    pub start: Option<Mark>,
    #[serde(default)]
    pub end: Option<Mark>,
}

/// A stretch of a thread on a line.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Span {
    pub line: u32,
    pub from_us: u64,
    pub to_us: u64,
    /// `true`: most of it off the CPU; `false`: on it; `None`: not measured, or too short to tell
    pub idle: Option<bool>,
    /// the line had not finished when the trace was stopped
    pub unfinished: bool,
    /// the step to show for it
    pub step: u32,
    /// how many stretches are drawn as this one (`line` is the longest one's)
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lane {
    pub id: u32,
    pub name: String,
    pub spans: Vec<Span>,
}

/// The lanes of `steps` (in the order they happened). `stopped_us`: when the trace was cut short, if it was.
pub fn lanes(steps: &[TraceStep], seen: &[ThreadSeen], stopped_us: Option<u64>) -> Vec<Lane> {
    let mut out: Vec<Lane> = seen
        .iter()
        .map(|s| Lane {
            id: s.id,
            name: s.name.clone(),
            spans: spans_of(steps, s, stopped_us),
        })
        .filter(|l| !l.spans.is_empty())
        .collect();
    out.sort_by_key(|l| l.id);
    let end = out
        .iter()
        .flat_map(|l| l.spans.iter().map(|s| s.to_us))
        .max()
        .unwrap_or(0);
    for l in &mut out {
        l.spans = join_tiny(std::mem::take(&mut l.spans), end / TINY);
    }
    out
}

fn idle(from: &Mark, to: &Mark) -> Option<bool> {
    let wall = to.t_us.saturating_sub(from.t_us);
    let cpu = to.cpu_us?.saturating_sub(from.cpu_us?);
    let off = wall.saturating_sub(cpu);
    if off >= IDLE_MIN_US && off * 2 > wall {
        Some(true)
    } else if cpu * 2 >= wall {
        Some(false)
    } else {
        None
    }
}

fn spans_of(steps: &[TraceStep], seen: &ThreadSeen, stopped_us: Option<u64>) -> Vec<Span> {
    let mut out: Vec<Span> = vec![];
    // the line each open call is on: a call that returns goes back to the line of its caller
    let mut on: HashMap<u32, u32> = HashMap::new();
    // where the thread is from the last mark on: the mark, the line (`None`: the one of the next step), the step
    let mut last: Option<(&Mark, Option<u32>, usize)> = seen.start.as_ref().map(|m| (m, None, 0));
    // between two calls of the thread's own function (a pool waiting for work) it is on no line of the program
    let mut outside = false;
    for (i, s) in steps
        .iter()
        .enumerate()
        .filter(|(_, s)| s.mark.thread == seen.id)
    {
        if let (Some((from, line, step)), false) = (last, outside) {
            let (line, step) = (line.unwrap_or(s.line), line.map_or(i, |_| step));
            push(&mut out, line, from, &s.mark, step);
        }
        outside = false;
        let next = if s.event == "return" {
            let caller = s.depth.checked_sub(1).and_then(|d| on.get(&d)).copied();
            outside = caller.is_none();
            caller
        } else {
            on.insert(s.depth, s.line);
            // a Python module is entered on «line 0»: that time goes to its first real line
            Some(s.line).filter(|l| s.mark.before && *l > 0)
        };
        last = Some((&s.mark, next, i));
    }
    let Some((from, line, step)) = last.filter(|_| !outside) else {
        return out;
    };
    // the last line ran until the thread ended, or was still running when the trace stopped
    let line = line.or_else(|| steps.get(step).map(|s| s.line));
    let end = seen.end.as_ref().filter(|e| e.t_us >= from.t_us);
    match (end, stopped_us, line) {
        (Some(end), _, Some(l)) => push(&mut out, l, from, end, step),
        (None, Some(t), Some(l)) if t > from.t_us => out.push(Span {
            line: l,
            from_us: from.t_us,
            to_us: t,
            idle: None,
            unfinished: true,
            step: step as u32,
            count: 1,
        }),
        _ => {}
    }
    out
}

fn push(out: &mut Vec<Span>, line: u32, from: &Mark, to: &Mark, step: usize) {
    let idle = idle(from, to);
    if let Some(p) = out.last_mut() {
        if p.line == line && p.idle == idle && p.to_us == from.t_us {
            p.to_us = to.t_us;
            return;
        }
    }
    if to.t_us > from.t_us {
        out.push(Span {
            line,
            from_us: from.t_us,
            to_us: to.t_us,
            idle,
            unfinished: false,
            step: step as u32,
            count: 1,
        });
    }
}

/// Runs of neighbouring spans shorter than `min` become one: a loop of thousands of lines is one block.
fn join_tiny(spans: Vec<Span>, min: u64) -> Vec<Span> {
    let mut out: Vec<Span> = vec![];
    let mut longest = 0;
    for s in spans {
        let len = s.to_us - s.from_us;
        let tiny = len < min && !s.unfinished;
        if let Some(p) = out.last_mut() {
            if tiny && longest > 0 && longest < min && p.to_us == s.from_us {
                p.to_us = s.to_us;
                p.count += 1;
                if len > longest {
                    longest = len;
                    p.line = s.line;
                }
                if p.idle != s.idle {
                    p.idle = None;
                }
                continue;
            }
        }
        longest = if tiny { len } else { 0 };
        out.push(s);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mark(thread: u32, ms: u64, cpu_ms: u64, before: bool) -> Mark {
        Mark {
            thread,
            t_us: ms * 1000,
            cpu_us: Some(cpu_ms * 1000),
            before,
        }
    }
    fn step(line: u32, event: &str, depth: u32, mark: Mark) -> TraceStep {
        TraceStep {
            line,
            event: event.into(),
            func: "f".into(),
            depth,
            locals: vec![],
            stdout_len: 0,
            mark,
            heap: None,
        }
    }
    fn seen(id: u32, start: Option<Mark>, end: Option<Mark>) -> ThreadSeen {
        ThreadSeen {
            id,
            name: format!("t{id}"),
            start,
            end,
        }
    }
    fn brief(l: &Lane) -> Vec<(u32, u64, u64, Option<bool>)> {
        l.spans
            .iter()
            .map(|s| (s.line, s.from_us / 1000, s.to_us / 1000, s.idle))
            .collect()
    }

    #[test]
    fn steps_before_their_line_give_it_the_time_until_the_next_one() {
        let steps = vec![
            step(1, "line", 0, mark(0, 0, 0, true)),
            step(10, "call", 0, mark(1, 5, 0, true)),
            step(11, "line", 0, mark(1, 6, 1, true)),
            step(2, "line", 0, mark(0, 10, 10, true)),
            step(11, "return", 0, mark(1, 106, 2, false)),
            step(3, "line", 0, mark(0, 110, 11, true)),
        ];
        let l = lanes(
            &steps,
            &[
                seen(0, None, Some(mark(0, 120, 21, false))),
                seen(1, None, Some(mark(1, 107, 2, false))),
            ],
            None,
        );
        assert_eq!(
            brief(&l[0]),
            vec![
                (1, 0, 10, Some(false)),
                (2, 10, 110, Some(true)),
                (3, 110, 120, Some(false))
            ]
        );
        // after its own function returned the thread is on no line
        assert_eq!(
            brief(&l[1]),
            vec![(10, 5, 6, Some(false)), (11, 6, 106, Some(true))]
        );
        assert_eq!(l[1].spans[1].step, 2);
    }

    #[test]
    fn there_is_no_line_zero() {
        let steps = vec![
            step(0, "call", 0, mark(0, 0, 0, true)),
            step(1, "line", 0, mark(0, 2, 2, true)),
            step(2, "line", 0, mark(0, 4, 4, true)),
        ];
        let l = lanes(&steps, &[seen(0, None, None)], None);
        assert_eq!(brief(&l[0]), vec![(1, 0, 4, Some(false))]);
    }

    #[test]
    fn a_return_goes_back_to_the_line_of_the_caller() {
        let steps = vec![
            step(5, "line", 0, mark(0, 0, 0, true)),
            step(1, "call", 1, mark(0, 10, 10, true)),
            step(1, "return", 1, mark(0, 20, 20, false)),
            step(6, "line", 0, mark(0, 60, 20, true)),
        ];
        let l = lanes(&steps, &[seen(0, None, None)], None);
        assert_eq!(
            brief(&l[0]),
            vec![
                (5, 0, 10, Some(false)),
                (1, 10, 20, Some(false)),
                (5, 20, 60, Some(true))
            ]
        );
    }

    #[test]
    fn steps_after_their_line_take_the_time_that_came_before() {
        let steps = vec![
            step(3, "line", 0, mark(1, 40, 1, false)),
            step(4, "line", 0, mark(1, 60, 21, false)),
            // a tail expression: the step comes first
            step(5, "line", 0, mark(1, 61, 22, true)),
        ];
        let l = lanes(
            &steps,
            &[seen(
                1,
                Some(mark(1, 0, 0, false)),
                Some(mark(1, 91, 22, false)),
            )],
            None,
        );
        assert_eq!(
            brief(&l[0]),
            vec![
                (3, 0, 40, Some(true)),
                (4, 40, 60, Some(false)),
                (5, 60, 61, Some(false)),
                (5, 61, 91, Some(true))
            ]
        );
    }

    #[test]
    fn a_line_still_running_when_the_trace_stopped_is_said_and_not_explained() {
        let steps = vec![step(9, "line", 0, mark(1, 2, 0, true))];
        let l = lanes(&steps, &[seen(1, None, None)], Some(10_000_000));
        let s = &l[0].spans[0];
        assert!(s.unfinished && s.idle.is_none());
        assert_eq!((s.line, s.to_us), (9, 10_000_000));
    }

    #[test]
    fn without_a_cpu_clock_or_when_too_short_it_does_not_say() {
        let mut a = mark(0, 0, 0, true);
        a.cpu_us = None;
        assert_eq!(idle(&a, &mark(0, 90, 0, true)), None);
        assert_eq!(idle(&mark(0, 0, 0, true), &mark(0, 3, 0, true)), None);
        assert_eq!(
            idle(&mark(0, 0, 0, true), &mark(0, 3, 2, true)),
            Some(false)
        );
    }

    #[test]
    fn thousands_of_short_lines_are_one_block() {
        let mut steps: Vec<TraceStep> = (0..2000u64)
            .map(|i| {
                let m = Mark {
                    thread: 0,
                    t_us: i * 10,
                    cpu_us: Some(i * 10),
                    before: true,
                };
                step(1 + (i % 2) as u32, "line", 0, m)
            })
            .collect();
        steps.push(step(3, "line", 0, mark(0, 20, 20, true)));
        let l = lanes(
            &steps,
            &[seen(0, None, Some(mark(0, 500, 20, false)))],
            None,
        );
        assert_eq!(l[0].spans.len(), 2);
        assert_eq!(l[0].spans[0].count, 2000);
        assert_eq!((l[0].spans[1].line, l[0].spans[1].idle), (3, Some(true)));
    }
}
