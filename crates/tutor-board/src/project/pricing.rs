//! A2 — pricing a software project from what is measured, with every number saying where it came from.
//!
//! Three pure pieces, used by the Co-Dev's `pricing` tool (`/pricing`):
//!
//! - [`Facts`]: what the folder MEASURES — the specification (requirements by priority, built or not, criteria),
//!   the Project (issues by state, points done and open, the issues with no estimate, the velocity of the closed
//!   sprints) and the code (production and test lines). Nothing estimated.
//! - [`estimate`]: the arithmetic, deterministic and shown. The size in points, the hours a point takes as three
//!   values (low, likely, high: PERT) or derived from the team's velocity, the rates by role (from the person —
//!   never invented here), contingency, margin on the price, tax, extra and monthly costs, and a subscription.
//!   The model never does this arithmetic itself: it calls the tool and copies the result.
//! - [`check`]: the estimate document (`docs/pricing/estimate.md`) has an assumptions table whose every row says
//!   its source: `medido` (measured here), `pessoa` (the person said it), `pesquisa <URL> <AAAA-MM-DD>` (read on
//!   the web, marked as research, with where and when) or `suposição` (an assumption, to confirm).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::methods::is_test_path;
use super::reports::Velocity;
use super::reverse::is_production;
use super::spec::{self, Spec};
use super::{issue_requirements, Issue, Project};

/// The estimate document the method writes (relative to the project).
pub const ESTIMATE_FILE: &str = "docs/pricing/estimate.md";

/// Issue keys listed by name (the rest is a count).
const LIST_MAX: usize = 30;

// ---------------------------------------------------------------- facts

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    pub spec: SpecFacts,
    /// `None`: the folder has no Project yet.
    pub project: Option<ProjectFacts>,
    pub code: CodeFacts,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpecFacts {
    pub exists: bool,
    pub requirements: usize,
    /// By MoSCoW priority (`must`, `should`, `could`, `wont`; `none` when it says none).
    pub by_priority: BTreeMap<String, usize>,
    /// Requirements that say they are built.
    pub built: usize,
    pub criteria: usize,
    pub rules: usize,
    pub quality: usize,
    pub constraints: usize,
    /// Items still inferred from the code (not confirmed by a person).
    pub inferred: usize,
    /// Requirements no issue of the Project implements (only with a Project; `wont` excluded).
    pub without_issue: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFacts {
    pub method: String,
    pub iter_days: u32,
    pub issues: usize,
    pub by_state: BTreeMap<String, usize>,
    pub points_total: u32,
    pub points_done: u32,
    pub points_open: u32,
    /// Open issues with no estimate (keys, at most [`LIST_MAX`]) and how many there are.
    pub unestimated_open: Vec<String>,
    pub unestimated_count: usize,
    /// Points finished per closed sprint, oldest first.
    pub velocity: Vec<SprintPoints>,
    pub velocity_mean: Option<f64>,
    pub velocity_min: Option<u32>,
    pub velocity_max: Option<u32>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SprintPoints {
    pub name: String,
    pub points: u32,
    /// Started before the history was recorded (only the finished points are known).
    pub partial: bool,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodeFacts {
    pub production_files: usize,
    pub production_lines: usize,
    pub test_files: usize,
    pub test_lines: usize,
    /// Production lines by file extension.
    pub by_language: BTreeMap<String, usize>,
}

/// What the specification measures; with the Project's issues, the requirements no issue implements.
pub fn spec_facts(s: &Spec, issues: Option<&[Issue]>) -> SpecFacts {
    let mut by_priority = BTreeMap::new();
    for r in &s.requirements {
        *by_priority
            .entry(spec::priority(r).unwrap_or("none").to_string())
            .or_insert(0) += 1;
    }
    let without_issue = match issues {
        None => vec![],
        Some(issues) => {
            let linked: Vec<String> = issues.iter().flat_map(issue_requirements).collect();
            s.requirements
                .iter()
                .filter(|r| spec::priority(r) != Some("wont") && !linked.contains(&r.id))
                .map(|r| r.id.clone())
                .collect()
        }
    };
    SpecFacts {
        exists: s.exists,
        requirements: s.requirements.len(),
        by_priority,
        built: s.requirements.iter().filter(|r| spec::built(r)).count(),
        criteria: s.requirements.iter().map(|r| r.criteria.len()).sum(),
        rules: s.rules.len(),
        quality: s.quality.len(),
        constraints: s.constraints.len(),
        inferred: s.items().filter(|i| spec::inferred(i)).count(),
        without_issue,
    }
}

/// What the Project measures: points by state, the unestimated open issues, the velocity of its closed sprints.
pub fn project_facts(p: &Project, velocity: &[Velocity]) -> ProjectFacts {
    let mut by_state = BTreeMap::new();
    let (mut total, mut done) = (0u32, 0u32);
    let mut unestimated = vec![];
    for i in &p.issues {
        *by_state.entry(i.state.clone()).or_insert(0) += 1;
        let pts = i.points.unwrap_or(0);
        total += pts;
        if i.state == "done" {
            done += pts;
        } else if i.points.is_none() {
            unestimated.push(i.key.clone());
        }
    }
    let velocity: Vec<SprintPoints> = velocity
        .iter()
        .map(|v| SprintPoints {
            name: v.name.clone(),
            points: v.points,
            partial: v.partial,
        })
        .collect();
    let pts: Vec<u32> = velocity.iter().map(|v| v.points).collect();
    ProjectFacts {
        method: p.method.clone(),
        iter_days: p.iter_days,
        issues: p.issues.len(),
        by_state,
        points_total: total,
        points_done: done,
        points_open: total - done,
        unestimated_count: unestimated.len(),
        unestimated_open: unestimated.into_iter().take(LIST_MAX).collect(),
        velocity_mean: (!pts.is_empty())
            .then(|| pts.iter().map(|&v| v as f64).sum::<f64>() / pts.len() as f64),
        velocity_min: pts.iter().copied().min(),
        velocity_max: pts.iter().copied().max(),
        velocity,
    }
}

/// Production and test code from the project's files and their line counts (path relative to the project).
pub fn code_facts(files: &[(String, usize)]) -> CodeFacts {
    let mut c = CodeFacts::default();
    for (path, lines) in files {
        if is_production(path) {
            c.production_files += 1;
            c.production_lines += lines;
            let ext = path
                .rsplit('/')
                .next()
                .and_then(|n| n.rsplit_once('.'))
                .map(|(_, e)| e.to_ascii_lowercase())
                .unwrap_or_default();
            *c.by_language.entry(ext).or_insert(0) += lines;
        } else if is_test_path(path) && is_production(&strip_test(path)) {
            c.test_files += 1;
            c.test_lines += lines;
        }
    }
    c
}

/// A test file is source code in a test place: the same path without the test markers is a source file.
fn strip_test(path: &str) -> String {
    path.split('/')
        .filter(|s| !matches!(*s, "tests" | "test" | "__tests__" | "spec" | "e2e"))
        .collect::<Vec<_>>()
        .join("/")
        .replace(".test.", ".")
        .replace(".spec.", ".")
        .replace("_test.", ".")
}

/// The facts as the model reads them, every number labelled as measured.
pub fn render_facts(f: &Facts) -> String {
    let mut o = String::from(
        "Measured in this folder now (source for each: «medido»).\n\n## Specification\n",
    );
    let s = &f.spec;
    if !s.exists {
        o.push_str("- no docs/spec: the size comes from the Project or from the person (`/spec` writes one)\n");
    } else {
        let pr: Vec<String> = s
            .by_priority
            .iter()
            .map(|(k, v)| format!("{k} {v}"))
            .collect();
        o.push_str(&format!(
            "- requirements: {} ({}); built: {}; acceptance criteria: {}\n- business rules: {}; quality requirements: {}; constraints: {}\n",
            s.requirements,
            if pr.is_empty() { "-".into() } else { pr.join(", ") },
            s.built,
            s.criteria,
            s.rules,
            s.quality,
            s.constraints
        ));
        if s.inferred > 0 {
            o.push_str(&format!(
                "- {} items still inferred from the code (not confirmed by a person)\n",
                s.inferred
            ));
        }
        if !s.without_issue.is_empty() {
            o.push_str(&format!(
                "- requirements no issue implements (no estimate yet): {}\n",
                s.without_issue.join(", ")
            ));
        }
    }
    o.push_str("\n## Project\n");
    match &f.project {
        None => o.push_str(
            "- no Project in this folder: no points nor velocity (the person can give a size)\n",
        ),
        Some(p) => {
            let st: Vec<String> = p.by_state.iter().map(|(k, v)| format!("{k} {v}")).collect();
            o.push_str(&format!(
                "- method {}, iterations of {} days; {} issues ({})\n- points: {} total, {} done, {} open\n",
                p.method,
                p.iter_days,
                p.issues,
                if st.is_empty() { "-".into() } else { st.join(", ") },
                p.points_total,
                p.points_done,
                p.points_open
            ));
            if p.unestimated_count > 0 {
                let more = p.unestimated_count - p.unestimated_open.len();
                o.push_str(&format!(
                    "- open issues with no estimate: {} ({}{})\n",
                    p.unestimated_count,
                    p.unestimated_open.join(", "),
                    if more > 0 {
                        format!(" and {more} more")
                    } else {
                        String::new()
                    }
                ));
            }
            if p.velocity.is_empty() {
                o.push_str("- velocity: no closed sprint yet\n");
            } else {
                let v: Vec<String> = p
                    .velocity
                    .iter()
                    .map(|v| {
                        format!(
                            "{} {}{}",
                            v.name,
                            v.points,
                            if v.partial { " (partial)" } else { "" }
                        )
                    })
                    .collect();
                o.push_str(&format!(
                    "- velocity (points finished per closed sprint): {}; mean {:.1}, min {}, max {}\n",
                    v.join(", "),
                    p.velocity_mean.unwrap_or(0.0),
                    p.velocity_min.unwrap_or(0),
                    p.velocity_max.unwrap_or(0)
                ));
            }
        }
    }
    let c = &f.code;
    o.push_str(&format!(
        "\n## Code\n- production: {} files, {} lines; tests: {} files, {} lines\n",
        c.production_files, c.production_lines, c.test_files, c.test_lines
    ));
    if !c.by_language.is_empty() {
        let mut langs: Vec<(&String, &usize)> = c.by_language.iter().collect();
        langs.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
        let l: Vec<String> = langs
            .iter()
            .take(8)
            .map(|(k, v)| format!(".{k} {v}"))
            .collect();
        o.push_str(&format!(
            "- production lines by extension: {}\n",
            l.join(", ")
        ));
    }
    o
}

// ---------------------------------------------------------------- estimate

/// Low, likely and high (a three-point estimate).
#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Three {
    pub low: f64,
    pub likely: f64,
    pub high: f64,
}

/// The hours a point takes, derived from the team's own pace: the points finished per iteration, the working
/// days of an iteration and how many people worked full time.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct VelocityBasis {
    pub per_iteration: Vec<f64>,
    pub working_days: f64,
    pub team_size: f64,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Role {
    pub name: String,
    /// Per hour, in the estimate's currency.
    pub rate: f64,
    /// The part of the effort this role does (the shares add up to 1).
    pub share: f64,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Cost {
    pub name: String,
    pub amount: f64,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Subscription {
    /// Months over which the build is paid back.
    pub months: u32,
    pub customers: u32,
}

fn eight() -> f64 {
    8.0
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EstimateInput {
    /// ISO 4217 (`AOA`, `EUR`, `USD`, `BRL`).
    pub currency: String,
    /// The size of the work, in story points.
    pub points: f64,
    #[serde(default)]
    pub hours_per_point: Option<Three>,
    #[serde(default)]
    pub velocity: Option<VelocityBasis>,
    pub roles: Vec<Role>,
    #[serde(default = "eight")]
    pub hours_per_day: f64,
    /// People working full time (for the duration when the velocity does not give it).
    #[serde(default)]
    pub team_size: Option<f64>,
    #[serde(default)]
    pub contingency_pct: f64,
    /// The margin ON THE PRICE: price = cost ÷ (1 − margin).
    #[serde(default)]
    pub margin_pct: f64,
    #[serde(default)]
    pub tax_pct: f64,
    /// One-off costs besides the work (licences, devices, design…).
    #[serde(default)]
    pub extras: Vec<Cost>,
    /// Running costs per month (hosting, support…).
    #[serde(default)]
    pub monthly: Vec<Cost>,
    #[serde(default)]
    pub subscription: Option<Subscription>,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Range {
    pub low: f64,
    pub expected: f64,
    pub high: f64,
}

impl Range {
    fn map(self, f: impl Fn(f64) -> f64) -> Range {
        Range {
            low: f(self.low),
            expected: f(self.expected),
            high: f(self.high),
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Estimate {
    pub currency: String,
    pub points: f64,
    pub hours_per_point: Range,
    pub effort_hours: Range,
    /// Working days (`None`: neither a velocity nor a team size).
    pub duration_days: Option<Range>,
    pub blended_rate: f64,
    /// The expected labour cost of each role.
    pub by_role: Vec<(String, f64)>,
    pub labour: Range,
    pub cost: Range,
    pub price: Range,
    pub price_with_tax: Range,
    pub monthly_running: f64,
    /// Per customer per month, with tax.
    pub subscription: Option<Range>,
    /// How each number was computed, with the values.
    pub formulas: Vec<String>,
}

fn pert(t: Three) -> f64 {
    (t.low + 4.0 * t.likely + t.high) / 6.0
}

fn pct_ok(v: f64, max: f64) -> bool {
    v.is_finite() && (0.0..=max).contains(&v)
}

/// The estimate, or every problem with its input (the model fixes them all at once).
pub fn estimate(i: &EstimateInput) -> Result<Estimate, Vec<String>> {
    let mut errs = vec![];
    let cur = i.currency.trim();
    if cur.len() != 3 || !cur.chars().all(|c| c.is_ascii_uppercase()) {
        errs.push(format!(
            "currency «{cur}» is not an ISO 4217 code (AOA, EUR, USD, BRL)"
        ));
    }
    if !(i.points.is_finite() && i.points > 0.0) {
        errs.push("points must be more than 0".into());
    }
    let hpp = match (&i.hours_per_point, &i.velocity) {
        (Some(_), Some(_)) | (None, None) => {
            errs.push("give exactly one of hours_per_point (low, likely, high) or velocity".into());
            None
        }
        (Some(t), None) => {
            if !(t.low > 0.0 && t.low <= t.likely && t.likely <= t.high && t.high.is_finite()) {
                errs.push("hours_per_point needs 0 < low ≤ likely ≤ high".into());
                None
            } else {
                Some(*t)
            }
        }
        (None, Some(v)) => {
            if v.per_iteration.is_empty()
                || v.per_iteration.iter().any(|p| !(p.is_finite() && *p > 0.0))
            {
                errs.push(
                    "velocity.per_iteration needs at least one value, each more than 0".into(),
                );
                None
            } else if !(v.working_days > 0.0 && v.working_days <= 60.0) {
                errs.push("velocity.working_days must be between 0 and 60".into());
                None
            } else if !(v.team_size > 0.0 && v.team_size <= 200.0) {
                errs.push("velocity.team_size must be between 0 and 200".into());
                None
            } else {
                let hours = v.team_size * i.hours_per_day * v.working_days;
                let max = v.per_iteration.iter().cloned().fold(f64::MIN, f64::max);
                let min = v.per_iteration.iter().cloned().fold(f64::MAX, f64::min);
                let mean = v.per_iteration.iter().sum::<f64>() / v.per_iteration.len() as f64;
                Some(Three {
                    low: hours / max,
                    likely: hours / mean,
                    high: hours / min,
                })
            }
        }
    };
    if !(i.hours_per_day >= 1.0 && i.hours_per_day <= 24.0) {
        errs.push("hours_per_day must be between 1 and 24".into());
    }
    if let Some(t) = i.team_size {
        if !(t > 0.0 && t <= 200.0) {
            errs.push("team_size must be between 0 and 200".into());
        }
    }
    if i.roles.is_empty() {
        errs.push(
            "roles: give at least one role with its rate per hour and its share of the work".into(),
        );
    }
    for r in &i.roles {
        if r.name.trim().is_empty()
            || !(r.rate.is_finite() && r.rate >= 0.0)
            || !(r.share > 0.0 && r.share <= 1.0)
        {
            errs.push(format!(
                "role «{}»: a name, a rate ≥ 0 and a share between 0 and 1",
                r.name
            ));
        }
    }
    let shares: f64 = i.roles.iter().map(|r| r.share).sum();
    if !i.roles.is_empty() && (shares - 1.0).abs() > 0.01 {
        errs.push(format!("the role shares add up to {shares:.2}, not 1"));
    }
    if !pct_ok(i.contingency_pct, 100.0) {
        errs.push("contingency_pct must be between 0 and 100".into());
    }
    if !pct_ok(i.margin_pct, 95.0) {
        errs.push("margin_pct must be between 0 and 95 (it is the margin on the price)".into());
    }
    if !pct_ok(i.tax_pct, 100.0) {
        errs.push("tax_pct must be between 0 and 100".into());
    }
    for c in i.extras.iter().chain(&i.monthly) {
        if c.name.trim().is_empty() || !(c.amount.is_finite() && c.amount >= 0.0) {
            errs.push(format!("cost «{}»: a name and an amount ≥ 0", c.name));
        }
    }
    if let Some(s) = i.subscription {
        if s.months == 0 || s.customers == 0 {
            errs.push("subscription: months and customers must be at least 1".into());
        }
    }
    let Some(hpp_three) = hpp.filter(|_| errs.is_empty()) else {
        return Err(errs);
    };

    let c = cur.to_string();
    let mut f = vec![];
    let hpp = Range {
        low: hpp_three.low,
        expected: pert(hpp_three),
        high: hpp_three.high,
    };
    match &i.velocity {
        Some(v) => f.push(format!(
            "hours per point from the velocity: {} people × {} h/day × {} working days ÷ points per iteration (max {}, mean {:.2}, min {}) = {:.2} / {:.2} / {:.2}; expected (PERT) = (low + 4×likely + high) ÷ 6 = {:.2}",
            num(v.team_size),
            num(i.hours_per_day),
            num(v.working_days),
            num(v.per_iteration.iter().cloned().fold(f64::MIN, f64::max)),
            v.per_iteration.iter().sum::<f64>() / v.per_iteration.len() as f64,
            num(v.per_iteration.iter().cloned().fold(f64::MAX, f64::min)),
            hpp_three.low,
            hpp_three.likely,
            hpp_three.high,
            hpp.expected
        )),
        None => f.push(format!(
            "hours per point (PERT): ({} + 4×{} + {}) ÷ 6 = {:.2}",
            num(hpp_three.low),
            num(hpp_three.likely),
            num(hpp_three.high),
            hpp.expected
        )),
    }
    let effort = hpp.map(|h| h * i.points);
    f.push(format!(
        "effort = {} points × hours per point = {:.0} / {:.0} / {:.0} h",
        num(i.points),
        effort.low,
        effort.expected,
        effort.high
    ));
    let people = i.velocity.as_ref().map(|v| v.team_size).or(i.team_size);
    let duration = people.map(|n| effort.map(|h| h / (i.hours_per_day * n)));
    match (people, duration) {
        (Some(n), Some(d)) => f.push(format!(
            "duration = effort ÷ ({} h/day × {} people) = {:.0} / {:.0} / {:.0} working days",
            num(i.hours_per_day),
            num(n),
            d.low,
            d.expected,
            d.high
        )),
        _ => f.push("duration: not computed (give team_size or a velocity)".into()),
    }
    let blended: f64 = i.roles.iter().map(|r| r.rate * r.share).sum();
    let parts: Vec<String> = i
        .roles
        .iter()
        .map(|r| format!("{} {}×{}", r.name, num(r.rate), num(r.share)))
        .collect();
    f.push(format!(
        "blended rate = Σ rate × share = {} = {} {c}/h",
        parts.join(" + "),
        money(blended)
    ));
    let labour = effort.map(|h| h * blended);
    f.push(format!(
        "labour = effort × blended rate = {} / {} / {} {c}",
        money(labour.low),
        money(labour.expected),
        money(labour.high)
    ));
    let extras: f64 = i.extras.iter().map(|e| e.amount).sum();
    let cont = i.contingency_pct / 100.0;
    let cost = labour.map(|l| l * (1.0 + cont) + extras);
    f.push(format!(
        "cost = labour × (1 + {}% contingency) + {} {c} extras = {} / {} / {} {c}",
        num(i.contingency_pct),
        money(extras),
        money(cost.low),
        money(cost.expected),
        money(cost.high)
    ));
    let m = i.margin_pct / 100.0;
    let price = cost.map(|x| x / (1.0 - m));
    f.push(format!(
        "price = cost ÷ (1 − {}% margin) = {} / {} / {} {c}",
        num(i.margin_pct),
        money(price.low),
        money(price.expected),
        money(price.high)
    ));
    let t = i.tax_pct / 100.0;
    let with_tax = price.map(|x| x * (1.0 + t));
    f.push(format!(
        "price with tax = price × (1 + {}%) = {} / {} / {} {c}",
        num(i.tax_pct),
        money(with_tax.low),
        money(with_tax.expected),
        money(with_tax.high)
    ));
    let monthly: f64 = i.monthly.iter().map(|e| e.amount).sum();
    let subscription = i.subscription.map(|s| {
        let (mo, cu) = (s.months as f64, s.customers as f64);
        let r = price.map(|p| (p / mo + monthly / (1.0 - m)) / cu * (1.0 + t));
        f.push(format!(
            "subscription per customer per month = (price ÷ {mo} months + {} {c} running per month ÷ (1 − margin)) ÷ {cu} customers × (1 + tax) = {} / {} / {} {c}",
            money(monthly),
            money(r.low),
            money(r.expected),
            money(r.high)
        ));
        r
    });
    Ok(Estimate {
        currency: c,
        points: i.points,
        hours_per_point: hpp,
        effort_hours: effort,
        duration_days: duration,
        blended_rate: blended,
        by_role: i
            .roles
            .iter()
            .map(|r| (r.name.clone(), effort.expected * r.share * r.rate))
            .collect(),
        labour,
        cost,
        price,
        price_with_tax: with_tax,
        monthly_running: monthly,
        subscription,
        formulas: f,
    })
}

fn num(v: f64) -> String {
    if v.fract() == 0.0 && v.abs() < 1e15 {
        format!("{}", v as i64)
    } else {
        format!("{v:.2}")
    }
}

/// `1234567.891` → `1 234 567.89` (a space between thousands: no locale decides it).
pub fn money(v: f64) -> String {
    let s = format!("{:.2}", v.abs());
    let (int, dec) = s.split_once('.').unwrap_or((&s, "00"));
    let mut out = String::new();
    for (n, ch) in int.chars().enumerate() {
        if n > 0 && (int.len() - n) % 3 == 0 {
            out.push(' ');
        }
        out.push(ch);
    }
    format!("{}{out}.{dec}", if v < 0.0 { "-" } else { "" })
}

/// The estimate as the model copies it into the document.
pub fn render_estimate(e: &Estimate) -> String {
    let c = &e.currency;
    let row = |name: &str, r: Range, unit: &str, m: bool| {
        let v = |x: f64| if m { money(x) } else { format!("{x:.0}") };
        format!(
            "| {name} | {} | {} | {} | {unit} |\n",
            v(r.low),
            v(r.expected),
            v(r.high)
        )
    };
    let mut o = String::from(
        "Computed by the host (copy these numbers; never recompute them).\n\n| | low | expected | high | |\n|---|---:|---:|---:|---|\n",
    );
    o.push_str(&format!(
        "| hours per point | {:.2} | {:.2} | {:.2} | h |\n",
        e.hours_per_point.low, e.hours_per_point.expected, e.hours_per_point.high
    ));
    o.push_str(&row("effort", e.effort_hours, "h", false));
    if let Some(d) = e.duration_days {
        o.push_str(&row("duration", d, "working days", false));
    }
    o.push_str(&row("labour", e.labour, c, true));
    o.push_str(&row("cost", e.cost, c, true));
    o.push_str(&row("price", e.price, c, true));
    o.push_str(&row("price with tax", e.price_with_tax, c, true));
    if let Some(s) = e.subscription {
        o.push_str(&row("subscription / customer / month", s, c, true));
    }
    o.push_str(&format!(
        "\nBlended rate: {} {c}/h. Expected labour by role: ",
        money(e.blended_rate)
    ));
    let roles: Vec<String> = e
        .by_role
        .iter()
        .map(|(n, v)| format!("{n} {} {c}", money(*v)))
        .collect();
    o.push_str(&roles.join(", "));
    if e.monthly_running > 0.0 {
        o.push_str(&format!(
            ". Running costs: {} {c}/month",
            money(e.monthly_running)
        ));
    }
    o.push_str(".\n\nHow:\n");
    for l in &e.formulas {
        o.push_str(&format!("- {l}\n"));
    }
    o
}

// ---------------------------------------------------------------- check

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckProblem {
    pub code: &'static str,
    /// An error must be fixed; otherwise a warning for the human.
    pub error: bool,
    pub line: usize,
    pub message: String,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckReport {
    pub assumptions: usize,
    /// `measured`, `person`, `research`, `assumption` → rows.
    pub by_source: BTreeMap<String, usize>,
    /// The rows that are assumptions (their first cell): the person confirms them.
    pub to_confirm: Vec<String>,
    pub problems: Vec<CheckProblem>,
}

fn fold(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' => 'a',
            'é' | 'ê' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' => 'o',
            'ú' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

fn cells(line: &str) -> Vec<String> {
    let t = line.trim().trim_start_matches('|').trim_end_matches('|');
    t.split('|').map(|c| c.trim().to_string()).collect()
}

fn is_separator(line: &str) -> bool {
    let t = line.trim();
    t.starts_with('|') && t.contains('-') && t.chars().all(|c| matches!(c, '|' | '-' | ':' | ' '))
}

const SOURCE_HEADERS: &[&str] = &["fonte", "source", "origem"];

/// Days since 1970-01-01 of an `AAAA-MM-DD` date.
pub fn days_of(date: &str) -> Option<i64> {
    let mut p = date.splitn(3, '-');
    let (y, m, d): (i64, i64, i64) = (
        p.next()?.parse().ok()?,
        p.next()?.parse().ok()?,
        p.next()?.parse().ok()?,
    );
    if date.len() != 10 || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    // Howard Hinnant's days_from_civil
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

/// The `AAAA-MM-DD` of a Unix time (UTC).
pub fn date_of(unix_secs: i64) -> String {
    let z = unix_secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

fn find_date(text: &str) -> Option<&str> {
    let b = text.as_bytes();
    (0..b.len().saturating_sub(9)).find_map(|i| {
        let w = text.get(i..i + 10)?;
        let ok = w.bytes().enumerate().all(|(n, c)| match n {
            4 | 7 => c == b'-',
            _ => c.is_ascii_digit(),
        });
        let edge = |j: Option<&u8>| j.is_none_or(|c| !c.is_ascii_digit());
        (ok && edge(i.checked_sub(1).and_then(|j| b.get(j))) && edge(b.get(i + 10))).then_some(w)
    })
}

fn has_url(text: &str) -> bool {
    text.split(|c: char| c.is_whitespace() || c == '<' || c == '>' || c == '(' || c == ')')
        .any(|w| (w.starts_with("https://") || w.starts_with("http://")) && w.len() > 10)
}

/// Research older than this is flagged (prices and rates move).
const RESEARCH_OLD_DAYS: i64 = 365;

/// Every row of the assumptions tables of the estimate document says its source; `today` is `AAAA-MM-DD`.
pub fn check(text: &str, today: &str) -> CheckReport {
    let mut rep = CheckReport::default();
    let today = days_of(today);
    let lines: Vec<&str> = text.lines().collect();
    let mut found = false;
    let mut n = 0;
    while n < lines.len() {
        let is_table =
            lines[n].trim().starts_with('|') && lines.get(n + 1).is_some_and(|l| is_separator(l));
        if !is_table {
            n += 1;
            continue;
        }
        let header = cells(lines[n]);
        let col = header
            .iter()
            .position(|h| SOURCE_HEADERS.iter().any(|s| fold(h).starts_with(s)));
        n += 2;
        while n < lines.len() && lines[n].trim().starts_with('|') {
            if let Some(col) = col {
                found = true;
                let row = cells(lines[n]);
                let line = n + 1;
                let what = row.first().cloned().unwrap_or_default();
                rep.assumptions += 1;
                let src = row.get(col).map(String::as_str).unwrap_or("").trim();
                let first = fold(src)
                    .split(|c: char| !c.is_alphanumeric())
                    .next()
                    .unwrap_or("")
                    .to_string();
                let kind = match first.as_str() {
                    "medido" | "measured" => Some("measured"),
                    "pessoa" | "person" => Some("person"),
                    "pesquisa" | "research" => Some("research"),
                    "suposicao" | "assumption" => Some("assumption"),
                    _ => None,
                };
                match kind {
                    None if src.is_empty() => rep.problems.push(CheckProblem {
                        code: "NO_SOURCE",
                        error: true,
                        line,
                        message: format!("«{what}» has no source: medido, pessoa, pesquisa <URL> <AAAA-MM-DD> or suposição"),
                    }),
                    None => rep.problems.push(CheckProblem {
                        code: "BAD_SOURCE",
                        error: true,
                        line,
                        message: format!(
                            "«{what}»: the source «{src}» is not medido, pessoa, pesquisa <URL> <AAAA-MM-DD> nor suposição"
                        ),
                    }),
                    Some(k) => {
                        *rep.by_source.entry(k.to_string()).or_insert(0) += 1;
                        if k == "assumption" {
                            rep.to_confirm.push(what.clone());
                        }
                        if k == "research" {
                            if !has_url(src) {
                                rep.problems.push(CheckProblem {
                                    code: "RESEARCH_NO_URL",
                                    error: true,
                                    line,
                                    message: format!("«{what}» is research but says no URL (where it was read)"),
                                });
                            }
                            match find_date(src).and_then(days_of) {
                                None => rep.problems.push(CheckProblem {
                                    code: "RESEARCH_NO_DATE",
                                    error: true,
                                    line,
                                    message: format!("«{what}» is research but says no date (AAAA-MM-DD, when it was read)"),
                                }),
                                Some(d) => match today {
                                    Some(t) if d > t => rep.problems.push(CheckProblem {
                                        code: "RESEARCH_FUTURE_DATE",
                                        error: true,
                                        line,
                                        message: format!("«{what}»: the research date is after today"),
                                    }),
                                    Some(t) if t - d > RESEARCH_OLD_DAYS => rep.problems.push(CheckProblem {
                                        code: "RESEARCH_OLD",
                                        error: false,
                                        line,
                                        message: format!("«{what}»: the research is more than a year old — read it again"),
                                    }),
                                    _ => {}
                                },
                            }
                        }
                    }
                }
            }
            n += 1;
        }
    }
    if !found {
        rep.problems.push(CheckProblem {
            code: "NO_ASSUMPTIONS",
            error: true,
            line: 1,
            message: "no assumptions table: a table with a «Fonte» (or «Source») column, one row per number the estimate uses".into(),
        });
    }
    rep
}

pub fn render_check(file: &str, r: &CheckReport) -> String {
    let errors = r.problems.iter().filter(|p| p.error).count();
    let mut o = format!(
        "{file}: {} assumption rows ({}); {errors} errors, {} warnings.\n",
        r.assumptions,
        if r.by_source.is_empty() {
            "-".into()
        } else {
            r.by_source
                .iter()
                .map(|(k, v)| format!("{k} {v}"))
                .collect::<Vec<_>>()
                .join(", ")
        },
        r.problems.len() - errors
    );
    for p in &r.problems {
        o.push_str(&format!(
            "- {} line {} {}: {}\n",
            if p.error { "error" } else { "warning" },
            p.line,
            p.code,
            p.message
        ));
    }
    if !r.to_confirm.is_empty() {
        o.push_str(&format!(
            "Assumptions the person must confirm: {}\n",
            r.to_confirm.join("; ")
        ));
    }
    o
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> EstimateInput {
        serde_json::from_value(serde_json::json!({
            "currency": "AOA",
            "points": 40,
            "hours_per_point": {"low": 4, "likely": 6, "high": 14},
            "roles": [{"name": "dev", "rate": 10000, "share": 0.75}, {"name": "qa", "rate": 6000, "share": 0.25}],
            "team_size": 2,
            "contingency_pct": 10,
            "margin_pct": 20,
            "tax_pct": 14,
            "extras": [{"name": "design", "amount": 100000}],
            "monthly": [{"name": "hosting", "amount": 20000}],
            "subscription": {"months": 12, "customers": 10}
        }))
        .unwrap()
    }

    fn close(a: f64, b: f64) -> bool {
        (a - b).abs() < 1e-6
    }

    #[test]
    fn the_estimate_is_the_shown_arithmetic() {
        let e = estimate(&input()).unwrap();
        // PERT (4 + 24 + 14) / 6 = 7
        assert!(close(e.hours_per_point.expected, 7.0));
        assert!(
            close(e.effort_hours.low, 160.0)
                && close(e.effort_hours.expected, 280.0)
                && close(e.effort_hours.high, 560.0)
        );
        // 280 h ÷ (8 h × 2 people) = 17.5 days
        assert!(close(e.duration_days.unwrap().expected, 17.5));
        // blended 10000×0.75 + 6000×0.25 = 9000
        assert!(close(e.blended_rate, 9000.0));
        assert!(close(e.labour.expected, 2_520_000.0));
        // cost = 2 520 000 × 1.1 + 100 000
        assert!(close(e.cost.expected, 2_872_000.0));
        // price = cost ÷ 0.8, tax 14 %
        assert!(close(e.price.expected, 3_590_000.0));
        assert!(close(e.price_with_tax.expected, 4_092_600.0));
        // (3 590 000 ÷ 12 + 20 000 ÷ 0.8) ÷ 10 × 1.14
        let s = e.subscription.unwrap().expected;
        assert!(close(s, (3_590_000.0 / 12.0 + 25_000.0) / 10.0 * 1.14));
        assert!(close(e.by_role[0].1, 280.0 * 0.75 * 10000.0));
        let text = render_estimate(&e);
        assert!(
            text.contains("| price with tax | 2 399 700.00 | 4 092 600.00 |"),
            "{text}"
        );
        assert!(text.contains("price = cost ÷ (1 − 20% margin)"));
        assert!(text.contains("never recompute"));
    }

    #[test]
    fn the_hours_of_a_point_can_come_from_the_velocity() {
        let mut i = input();
        i.hours_per_point = None;
        i.team_size = None;
        i.velocity = Some(VelocityBasis {
            per_iteration: vec![16.0, 20.0, 24.0],
            working_days: 10.0,
            team_size: 2.0,
        });
        let e = estimate(&i).unwrap();
        // 2 × 8 × 10 = 160 h per iteration: 160/24, 160/20, 160/16
        assert!(close(e.hours_per_point.low, 160.0 / 24.0));
        assert!(close(e.hours_per_point.high, 10.0));
        let expected = (160.0 / 24.0 + 4.0 * 8.0 + 10.0) / 6.0;
        assert!(close(e.hours_per_point.expected, expected));
        assert!(close(
            e.duration_days.unwrap().expected,
            expected * 40.0 / 16.0
        ));
        assert!(e.formulas[0].contains("from the velocity"));
    }

    #[test]
    fn a_bad_input_says_every_problem() {
        let mut i = input();
        i.currency = "kz".into();
        i.velocity = Some(VelocityBasis {
            per_iteration: vec![10.0],
            working_days: 10.0,
            team_size: 1.0,
        });
        i.roles[0].share = 0.5;
        i.margin_pct = 100.0;
        let errs = estimate(&i).unwrap_err();
        let all = errs.join("\n");
        assert!(all.contains("ISO 4217"));
        assert!(all.contains("exactly one of hours_per_point"));
        assert!(all.contains("add up to 0.75"));
        assert!(all.contains("margin_pct"));
        assert!(serde_json::from_value::<EstimateInput>(serde_json::json!({
            "currency": "AOA", "points": 1, "roles": [], "invented": 1
        }))
        .is_err());
    }

    #[test]
    fn every_assumption_says_its_source() {
        let doc = "# Estimate\n\n| Item | Valor | Fonte |\n|---|---|---|\n\
| Pontos | 40 | medido (Project) |\n\
| Taxa dev | 10 000 AOA/h | pessoa |\n\
| Taxa de mercado | 9 500 AOA/h | pesquisa https://example.org/rates 2026-11-30 |\n\
| Taxa QA | 6 000 AOA/h | pesquisa https://example.org/qa |\n\
| Alojamento | 20 000 AOA | pesquisa 2026-11-30 |\n\
| Margem | 20 % | suposição |\n\
| Imposto | 14 % | memória |\n\
| Hosting antigo | 1 | research https://x.example/p 2024-01-01 |\n\
| Futuro | 1 | pesquisa https://x.example/p 2027-01-01 |\n\
| Vazio | 1 | |\n\n| Outra | tabela |\n|---|---|\n| sem | fonte |\n";
        let r = check(doc, "2026-12-05");
        assert_eq!(r.assumptions, 10);
        let codes: Vec<(&str, usize)> = r.problems.iter().map(|p| (p.code, p.line)).collect();
        assert_eq!(
            codes,
            [
                ("RESEARCH_NO_DATE", 8),
                ("RESEARCH_NO_URL", 9),
                ("BAD_SOURCE", 11),
                ("RESEARCH_OLD", 12),
                ("RESEARCH_FUTURE_DATE", 13),
                ("NO_SOURCE", 14),
            ]
        );
        assert!(!r.problems[3].error);
        assert_eq!(r.to_confirm, ["Margem"]);
        assert_eq!(r.by_source["research"], 5);
        let text = render_check(ESTIMATE_FILE, &r);
        assert!(
            text.contains("5 errors, 1 warnings") && text.contains("must confirm: Margem"),
            "{text}"
        );
        let none = check("# Estimate\n\nno table\n", "2026-12-05");
        assert_eq!(none.problems[0].code, "NO_ASSUMPTIONS");
    }

    #[test]
    fn dates_go_both_ways() {
        assert_eq!(days_of("1970-01-01"), Some(0));
        assert_eq!(date_of(0), "1970-01-01");
        for d in ["2000-02-29", "2026-12-05", "2024-12-31", "2100-03-01"] {
            assert_eq!(date_of(days_of(d).unwrap() * 86_400 + 3600), d);
        }
        assert_eq!(days_of("2026-13-01"), None);
        assert_eq!(
            find_date("pesquisa https://a.b/2026-1 2026-11-30."),
            Some("2026-11-30")
        );
    }

    #[test]
    fn the_code_counts_production_and_tests_apart() {
        let c = code_facts(&[
            ("src/cart.rs".into(), 120),
            ("src/lib.rs".into(), 30),
            ("tests/cart.rs".into(), 80),
            ("web/app.test.ts".into(), 20),
            ("web/app.ts".into(), 50),
            ("README.md".into(), 300),
            ("node_modules/x/index.js".into(), 999),
        ]);
        assert_eq!((c.production_files, c.production_lines), (3, 200));
        assert_eq!((c.test_files, c.test_lines), (2, 100));
        assert_eq!(c.by_language["rs"], 150);
        assert_eq!(money(1234567.891), "1 234 567.89");
        assert_eq!(money(-5.0), "-5.00");
    }

    #[test]
    fn the_spec_facts_count_priorities_and_unlinked_requirements() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("docs/spec")).unwrap();
        std::fs::write(
            d.path().join("docs/spec/requirements.md"),
            "# Requisitos\n\n## RF-1 — Registar\n\nPrioridade: Must\nEstado: implementado\nCódigo: src/a.rs\nCritérios:\n- Dado A, quando B, então C\n\n## RF-2 — Vender\n\nPrioridade: Should\nCritérios:\n- Dado A, quando B, então C\n- Dado D, quando E, então F\n\n## RF-3 — Exportar\n\nPrioridade: Won't\n",
        )
        .unwrap();
        let s = spec::load(d.path());
        let f = spec_facts(&s, Some(&[]));
        assert_eq!(f.requirements, 3);
        assert_eq!(f.by_priority["must"], 1);
        assert_eq!(f.by_priority["wont"], 1);
        assert_eq!((f.built, f.criteria), (1, 3));
        assert_eq!(f.without_issue, ["RF-1", "RF-2"]);
        assert!(spec_facts(&s, None).without_issue.is_empty());
        let text = render_facts(&Facts {
            spec: f,
            project: None,
            code: CodeFacts::default(),
        });
        assert!(
            text.contains("requirements: 3 (must 1, should 1, wont 1)"),
            "{text}"
        );
        assert!(text.contains("no Project in this folder"));
    }
}
