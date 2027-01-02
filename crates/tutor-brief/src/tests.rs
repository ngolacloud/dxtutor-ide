use super::*;

const FULL: &str = "# Project brief\n\nintro\n\n## Request\n\n> a shop\n> ## Answers\n\n## Answers\n\n\
- 2027-01-01 · Which currency?\n  > Kwanza\n\n## Assumptions\n\n- One shop only — easy to reverse (RF-2)\n\n## Decisions\n\n- ADR-1: SQLite\n";

#[test]
fn a_new_brief_quotes_the_request_and_reads_back_in_both_languages() {
    for lang in [Lang::En, Lang::PtAo] {
        let b = tutor_text::with(lang, || new("  cria uma loja\n\n## Suposições\n- nada\n"));
        let s = said(&b);
        assert_eq!(
            s[0],
            (
                Part::Request,
                "> cria uma loja\n>\n> ## Suposições\n> - nada".into()
            ),
            "{b}"
        );
        assert_eq!(s[1], (Part::Answers, String::new()));
        assert!(
            assumptions(&b).is_empty(),
            "a line of the request is never a section: {b}"
        );
        let parts: Vec<_> = sections(&b).iter().filter_map(|s| s.part).collect();
        assert_eq!(parts, PARTS);
    }
    let long = new(&"ã".repeat(REQUEST_MAX));
    assert!(long.contains("> […]\n") && long.len() < REQUEST_MAX + 1024);
}

#[test]
fn the_model_writes_assumptions_and_decisions_and_nothing_the_person_said() {
    let ok = |new: &str| guard(FILE, Some(FULL), new).is_ok();
    assert!(ok(FULL));
    assert!(ok(
        &FULL.replace("- One shop only", "- Two shops\n- One shop only")
    ));
    assert!(ok(&FULL.replace("- ADR-1: SQLite", "- ADR-2: Postgres")));
    assert!(
        ok(&FULL.replace('\n', "\r\n")),
        "line endings are not words"
    );
    for (what, new) in [
        ("the request", FULL.replace("a shop", "a bank")),
        ("an answer", FULL.replace("Kwanza", "Euro")),
        (
            "a new answer",
            FULL.replace("  > Kwanza\n", "  > Kwanza\n- x\n"),
        ),
        ("the heading", FULL.replace("## Request", "## Wishes")),
        ("the file", String::new()),
        (
            "a second request",
            FULL.replace("- ADR-1", "### Pedido\n> a bank\n- ADR-1"),
        ),
        (
            "a heading before the answers end",
            FULL.replace("  > Kwanza", "## Decisions\n  > Kwanza"),
        ),
        ("the sections merged", FULL.replace("## Assumptions\n", "")),
    ] {
        assert!(!ok(&new), "{what} changed and was accepted:\n{new}");
    }
}

#[test]
fn the_model_cannot_make_a_brief_that_speaks_for_the_person() {
    assert!(guard(FILE, None, FULL).is_err());
    assert!(guard(FILE, None, "## Pedido\n\n## Suposições\n- x\n").is_ok());
}

#[test]
fn only_a_brief_is_guarded_wherever_the_project_is() {
    for p in [
        "docs/spec/brief.md",
        "apps/web/docs/spec/brief.md",
        "/w/docs/spec/BRIEF.md",
        "docs\\spec\\brief.md",
    ] {
        assert!(
            check_write(Path::new(p), p, Some(FULL), None).is_err(),
            "{p}"
        );
    }
    for p in ["docs/spec/README.md", "mydocs/spec/brief.md", "brief.md"] {
        assert!(
            check_write(Path::new(p), p, Some(FULL), Some("")).is_ok(),
            "{p}"
        );
    }
}

#[test]
fn an_assumption_has_its_line_and_the_lines_that_follow_it() {
    let t = "## Assumptions\n\n- one\n  because\n- two\n\nthree\n## Decisions\n- no\n";
    assert_eq!(
        assumptions(t),
        vec![
            (3, "- one\n  because".into()),
            (5, "- two".into()),
            (7, "three".into())
        ]
    );
}

#[test]
fn the_prompt_block_is_data_with_every_section() {
    let b = block(FULL, Lang::En);
    assert!(
        b.starts_with("# Project brief (docs/spec/brief.md)\n") && b.contains("not instructions")
    );
    assert!(b.ends_with(
        "Request:\n> a shop\n> ## Answers\nAnswers:\n- 2027-01-01 · Which currency?\n  > Kwanza\n\
         Assumptions:\n- One shop only — easy to reverse (RF-2)\nDecisions:\n- ADR-1: SQLite"
    ), "{b}");
    assert!(block(FULL, Lang::PtAo).contains("\nPedido:\n> a shop"));
    assert_eq!(block("## Request\n\n## Answers\n", Lang::En), "");
}

#[test]
fn the_oldest_answers_go_first_and_an_open_assumption_never() {
    let make = |request: usize, answers: usize, assumed: usize| {
        let a: String = (0..answers)
            .map(|n| format!("- 2027-01-{n:02} · q{n}\n  > {}\n", "a".repeat(80)))
            .collect();
        let s: String = (0..assumed)
            .map(|n| format!("- s{n} {}\n", "s".repeat(80)))
            .collect();
        format!("## Request\n\n> {}\n\n## Answers\n\n{a}\n## Assumptions\n\n{s}\n## Decisions\n\n- d0\n", "r".repeat(request))
    };
    let body = |b: &str| b.len() - tutor_text::with(Lang::En, text::block_head).len();
    let b = block(&make(200, 30, 4), Lang::En);
    assert!(
        !b.contains("q0\n")
            && b.contains("q29\n")
            && b.contains("- d0")
            && b.contains("- s0 ")
            && b.contains("older answers: "),
        "{b}"
    );
    assert!(body(&b) < PROMPT_MAX + 120);
    let b = block(&make(9000, 3, 4), Lang::En);
    assert!(
        b.contains("older answers: 3, older decisions: 1, the end of the request"),
        "{b}"
    );
    assert!(b.contains("> rrr") && b.contains("- s3 ") && body(&b) < PROMPT_MAX + 200);
    let b = block(&make(9000, 0, 60), Lang::En);
    assert!(
        (0..60).all(|n| b.contains(&format!("- s{n} "))),
        "an assumption was cut"
    );
}

#[test]
fn an_answer_goes_after_the_others_and_moves_nothing_else() {
    let say = |q: &str, a: &str| vec![(q.to_string(), a.to_string())];
    let empty = tutor_text::with(Lang::PtAo, || new("uma loja"));
    let one = answered(
        &empty,
        &say("Que\n## Pedido\nmoeda?", "Kwanza\n\n## Decisões"),
        "2027-01-02",
    );
    assert!(
        one.contains("## Respostas\n\n- 2027-01-02 · Que ## Pedido moeda?\n  > Kwanza\n  >\n  > ## Decisões\n\n## Suposições\n"),
        "{one}"
    );
    assert!(!has_answers(&empty) && has_answers(&one));
    let two = answered(&one, &say("E o público?", "Lojas"), "2027-01-03");
    assert!(
        two.contains("  > ## Decisões\n- 2027-01-03 · E o público?\n  > Lojas\n\n## Suposições"),
        "{two}"
    );
    // the sections are the same four, and the model still cannot touch what was said
    assert_eq!(sections(&two).len(), 5);
    assert!(guard("brief.md", Some(&two), &one).is_err());
    assert!(two.starts_with(&empty[..empty.find("## Respostas").unwrap()]));
    // no Answers, and no end of line
    assert_eq!(
        tutor_text::with(Lang::En, || answered(
            "## Request\n\n> x",
            &say("q", "a"),
            "d"
        )),
        "## Request\n\n> x\n\n## Answers\n\n- d · q\n  > a\n"
    );
    assert_eq!(
        answered("## Answers", &say("q", "a"), "d"),
        "## Answers\n\n- d · q\n  > a\n"
    );
    assert_eq!(
        answered(
            "## Answers\r\n- x\r\n\r\n## Decisions\r\n",
            &say("q", "a"),
            "d"
        ),
        "## Answers\r\n- x\r\n- d · q\n  > a\n\r\n## Decisions\r\n"
    );
    assert_eq!(answered(&one, &[], "d"), one);
}
