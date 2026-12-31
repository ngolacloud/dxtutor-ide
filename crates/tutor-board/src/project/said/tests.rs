use super::*;
use tutor_text::{looks_portuguese, with};

/// One of each, as the store writes them.
fn all() -> Vec<Said> {
    let s = |t: &str| t.to_string();
    let fields = vec![
        Field::Title,
        Field::Kind,
        Field::Priority,
        Field::Estimate {
            from: None,
            to: Some(8),
        },
        Field::Assignee,
        Field::Pair,
        Field::Epic,
        Field::Component,
        Field::Cos,
        Field::StoryAs,
        Field::StoryWant,
        Field::StorySo,
        Field::Scope,
        Field::Requirements,
        Field::Budget,
        Field::Deps,
        Field::Dor,
        Field::Ready,
        Field::NotReady,
        Field::Description,
        Field::Dod,
        Field::Acceptance,
    ];
    let wip = Said::WipFull {
        state: s("review"),
        limit: 2,
        count: 2,
    };
    vec![
        Said::Integrated {
            target: s("main"),
            commit: s("abc"),
        },
        Said::IntegratedIn { target: s("main") },
        Said::PullRequest {
            number: 42,
            branch: s("feature/DX-1"),
            target: s("main"),
            url: s("https://example.test/42"),
        },
        Said::CriteriaAnswered,
        Said::CriteriaDone,
        Said::TestsPassed,
        Said::TestsFailed {
            summary: s("exit 1"),
        },
        Said::TestsSentBack,
        Said::NeedsHelp {
            attempts: 2,
            summary: s("exit 1"),
        },
        Said::ReviewReturned {
            review: 3,
            round: 1,
            limit: 2,
            findings: s("- [high bug] src/a.rs:1"),
        },
        Said::ReviewStillFinds {
            review: 5,
            findings: s("- [high bug] src/a.rs:1"),
        },
        Said::ReviewSentBack,
        Said::ReviewNeedsHelp { limit: 2 },
        Said::PersonApproved { review: 3 },
        Said::PersonRefused {
            review: 3,
            why: s("src/a.rs"),
        },
        Said::FromReview {
            review: 3,
            origin: s("DX-2"),
        },
        Said::StaysIn {
            state: s("progress"),
            why: vec![
                wip.clone(),
                Said::DodUnanswered {
                    items: vec![s("2 \"Reviewed\"")],
                },
            ],
        },
        Said::Edited { fields },
        Said::ApprovalFell,
        Said::ReadyFromBacklog,
        Said::FromInbox {
            source: s("Co-Dev"),
        },
        Said::ImportedDone {
            evidence: Evidence {
                files: vec![s("src/a.rs")],
                tests: vec![],
                note: s("works"),
            },
        },
        Said::OldBoard { id: s("DX-3") },
        Said::CarriedOver {
            from: s("S1"),
            to: None,
        },
        Said::Exception {
            rules: vec![s("wip")],
            reason: s("asked"),
        },
        Said::OneStep {
            key: s("DX-1"),
            from: s("todo"),
            to: s("review"),
        },
        Said::BlockedBy {
            key: s("DX-1"),
            why: s("waiting"),
        },
        wip,
        Said::Expedite {
            state: s("review"),
            limit: 2,
            count: 3,
        },
        Said::NotReady {
            key: s("DX-1"),
            missing: vec![],
        },
        Said::NotReady {
            key: s("DX-1"),
            missing: vec![Lack::Scope, Lack::DorItem(s("Design"))],
        },
        Said::NotDone {
            key: s("DX-1"),
            criteria: 1,
            items: 2,
        },
        Said::NoTestFirst {
            key: s("DX-1"),
            red: false,
        },
        Said::NoTestFirst {
            key: s("DX-1"),
            red: true,
        },
        Said::OverCapacity {
            sprint: s("One"),
            capacity: 5,
            total: 8,
        },
        Said::DodUnanswered {
            items: vec![s("1 \"Docs\"")],
        },
    ]
}

#[test]
fn the_catalogue_has_both_languages() {
    let bad = tutor_text::check(text::ALL);
    assert!(bad.is_empty(), "{bad:?}");
}

#[test]
fn everything_the_activity_says_comes_back_from_the_store_in_both_languages() {
    for s in all() {
        let (note, said) = Note::from(s.clone()).columns();
        assert_eq!(read(said.as_deref()), vec![s.clone()]);
        // the note is English whatever the interface: it is what an app without the codes shows
        let pt = with(Lang::PtAo, || Note::from(s.clone()).columns().0);
        assert_eq!(pt, note);
        assert!(!looks_portuguese(&note), "{note}");
        let shown_pt = with(Lang::PtAo, || shown(std::slice::from_ref(&s), note.clone()));
        assert_ne!(shown_pt, note, "{s:?}");
    }
}

#[test]
fn a_code_this_version_does_not_know_shows_the_note() {
    let said = read(Some(r#"[{"code":"fromTheFuture","x":1}]"#));
    assert!(said.is_empty());
    assert_eq!(shown(&said, "as written".into()), "as written");
}

#[test]
fn a_failed_run_is_known_by_its_code_and_in_the_notes_of_before() {
    let failed = [Said::TestsFailed {
        summary: "exit 1".into(),
    }];
    let why = |said: &[Said], note: &str| failed_tests(said, note);
    assert_eq!(why(&failed, "").as_deref(), Some("exit 1"));
    assert_eq!(why(&[Said::TestsPassed], ""), None);
    assert_eq!(
        why(&[], "os testes falharam: exit 1").as_deref(),
        Some("exit 1")
    );
    assert_eq!(why(&[], "os testes passaram"), None);
}
