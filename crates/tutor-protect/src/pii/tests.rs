use super::*;

fn kinds(s: &str) -> Vec<(Kind, String)> {
    find(s)
        .into_iter()
        .map(|f| (f.kind, s[f.start..f.end].to_string()))
        .collect()
}

#[test]
fn what_is_found_and_what_it_is() {
    let cases: &[(&str, Kind, &str)] = &[
        (
            "write to joana.silva@empresa.co.ao today",
            Kind::Email,
            "joana.silva@empresa.co.ao",
        ),
        (
            "ligar +244 923 456 789 amanhã",
            Kind::Phone,
            "+244 923 456 789",
        ),
        ("ou 923 456 789", Kind::Phone, "923 456 789"),
        ("cel (11) 91234-5678", Kind::Phone, "(11) 91234-5678"),
        ("Telefone: 222 123 456", Kind::Phone, "222 123 456"),
        (
            "phone=\"+55 11 91234-5678\"",
            Kind::Phone,
            "+55 11 91234-5678",
        ),
        (
            "IBAN AO06 0044 0000 6729 5030 1010 2 BAI",
            Kind::Iban,
            "AO06 0044 0000 6729 5030 1010 2",
        ),
        (
            "conta PT50000201231234567890154.",
            Kind::Iban,
            "PT50000201231234567890154",
        ),
        (
            "GB82 WEST 1234 5698 7654 32",
            Kind::Iban,
            "GB82 WEST 1234 5698 7654 32",
        ),
        (
            "card 4111 1111 1111 1111 exp",
            Kind::Card,
            "4111 1111 1111 1111",
        ),
        ("mc 5555555555554444", Kind::Card, "5555555555554444"),
        ("amex 3782-822463-10005", Kind::Card, "3782-822463-10005"),
        ("BI 004567890LA042", Kind::Bi, "004567890LA042"),
        ("NIF: 5417123456", Kind::Nif, "5417123456"),
        // an individual's NIF is the BI number: found as one, replaced all the same
        ("contribuinte nº 004567890LA042", Kind::Bi, "004567890LA042"),
        ("CPF 529.982.247-25", Kind::Cpf, "529.982.247-25"),
        ("cpf: 52998224725", Kind::Cpf, "52998224725"),
        ("CNPJ 11.222.333/0001-81", Kind::Cnpj, "11.222.333/0001-81"),
    ];
    for (text, kind, value) in cases {
        assert_eq!(kinds(text), vec![(*kind, value.to_string())], "{text}");
    }
}

#[test]
fn ordinary_code_and_invalid_numbers_are_left_alone() {
    for s in [
        "let t = 1733500000000; let s = 1733500000; let n = 923456789;",
        "version 1.0.0+20130313144700 and lodash@4.17.21 and actions/checkout@v4",
        "git clone git@github.com:ngolacloud/dxtutor-ide.git",
        "<img src=\"icon@2x.png\">",
        "mail user@example.com or a@b.test or root@localhost",
        "id 550e8400-e29b-41d4-a716-446655440000 sha 9ab4269ca7ef74c4ab311c42e6afa9d25ee5239a",
        "CPF 529.982.247-26 (wrong check digit), CNPJ 11.222.333/0001-82",
        "card 4111 1111 1111 1112 (fails Luhn), 1234567812345670 (no issuer)",
        "IBAN AO06 0044 0000 6729 5030 1010 3 (fails mod 97)",
        "NIF 5417123456 is only found with its word: 5417123456",
        "the date 2026-12-06 and 12:30:45 and 3.14159265358979",
        "{{PII_EMAIL_1_zzzz}} is not a value",
    ] {
        let found = kinds(s);
        // the NIF line has exactly the one with its word
        if s.starts_with("NIF") {
            assert_eq!(found, vec![(Kind::Nif, "5417123456".to_string())], "{s}");
        } else {
            assert!(found.is_empty(), "{s} → {found:?}");
        }
    }
}

#[test]
fn a_value_goes_as_a_placeholder_and_comes_back() {
    let text = "Contacto: maria@kwanza.ao, +244 923 111 222; again maria@kwanza.ao";
    let (out, o) = pseudonymize(text);
    assert!(
        !out.contains("maria@") && !out.contains("923 111 222"),
        "{out}"
    );
    assert_eq!(o.replaced, 3);
    // the same value is the same placeholder, in this call and the next
    let tokens: Vec<&str> = token_re().find_iter(&out).map(|m| m.as_str()).collect();
    assert_eq!(tokens.len(), 3);
    assert_eq!(tokens[0], tokens[2]);
    assert_ne!(tokens[0], tokens[1]);
    assert!(tokens[0].starts_with("{{PII_EMAIL_") && tokens[1].starts_with("{{PII_PHONE_"));
    let (again, o2) = pseudonymize("maria@kwanza.ao");
    assert_eq!(again, tokens[0]);
    assert!(o2.new.is_empty(), "already known");
    assert_eq!(restore(&out), text);
    // a placeholder this run never made stays
    assert_eq!(
        restore("{{PII_EMAIL_999999_0000}}"),
        "{{PII_EMAIL_999999_0000}}"
    );
}

#[test]
fn a_value_found_by_its_word_is_replaced_without_it_later() {
    let (first, _) = pseudonymize("NIF: 5419988776");
    let (later, o) = pseudonymize("pay 5419988776 now, not 54199887761");
    let token = first.trim_start_matches("NIF: ");
    assert_eq!(later, format!("pay {token} now, not 54199887761"));
    assert_eq!(o.replaced, 1);
}

#[test]
fn a_request_body_keeps_images_and_the_signed_reasoning() {
    let mut v = serde_json::json!({"messages": [
        {"role": "user", "content": [
            {"type": "text", "text": "send it to ana@banco.ao"},
            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "ana@banco.ao"}},
        ]},
        {"role": "assistant", "content": [
            {"type": "thinking", "thinking": "write ana@banco.ao", "signature": "sig"},
            {"type": "tool_use", "id": "t1", "name": "bash", "input": {"command": "mail ana@banco.ao"}},
        ]},
    ]});
    let o = pseudonymize_json(&mut v);
    assert_eq!(o.replaced, 2);
    let m = &v["messages"];
    assert!(m[0]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("{{PII_EMAIL_"));
    assert_eq!(m[0]["content"][1]["source"]["data"], "ana@banco.ao");
    assert_eq!(m[1]["content"][0]["thinking"], "write ana@banco.ao");
    let cmd = m[1]["content"][1]["input"]["command"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(cmd.starts_with("mail {{PII_EMAIL_"), "{cmd}");
    // what the model answers with the placeholder is the real value again here
    let mut input = serde_json::json!({"command": cmd, "n": 1});
    restore_json(&mut input);
    assert_eq!(
        input,
        serde_json::json!({"command": "mail ana@banco.ao", "n": 1})
    );
}

#[test]
fn the_web_search_results_are_the_servers_and_get_no_placeholders() {
    let result = serde_json::json!({"type": "web_search_tool_result", "tool_use_id": "srv1", "content": [
        {"type": "web_search_result", "url": "https://loja.ao", "title": "contacto: vendas@loja.ao", "encrypted_content": "Eq"},
    ]});
    let mut v = serde_json::json!({"messages": [{"role": "assistant", "content": [
        result.clone(),
        {"type": "text", "text": "escreve a vendas@loja.ao", "citations": [
            {"type": "web_search_result_location", "url": "https://loja.ao", "cited_text": "vendas@loja.ao", "encrypted_index": "Eq"}
        ]},
    ]}]});
    let o = pseudonymize_json(&mut v);
    assert_eq!(o.replaced, 1, "only the text");
    let c = &v["messages"][0]["content"];
    assert_eq!(c[0], result);
    assert_eq!(c[1]["citations"][0]["cited_text"], "vendas@loja.ao");
}

#[test]
fn a_streamed_answer_is_restored_wherever_it_is_cut() {
    let (text, _) = pseudonymize("Escreve a pedro@loja.ao e a +244 924 000 111.");
    let want = restore(&text);
    for cut in 1..text.len() {
        for cut2 in cut..text.len() {
            if !text.is_char_boundary(cut) || !text.is_char_boundary(cut2) {
                continue;
            }
            let mut r = Restorer::new();
            let mut got = r.push(&text[..cut]);
            got.push_str(&r.push(&text[cut..cut2]));
            got.push_str(&r.push(&text[cut2..]));
            got.push_str(&r.finish());
            assert_eq!(got, want, "cut at {cut}/{cut2}");
            assert!(!got.contains("{{PII_"), "{got}");
        }
    }
    // text that only looks like the start of one is not held for ever
    let mut r = Restorer::new();
    assert_eq!(r.push("a {{b}} c {"), "a {{b}} c ");
    assert_eq!(r.push("x"), "{x");
    assert_eq!(r.finish(), "");
}

#[test]
fn the_app_is_told_the_kinds_never_the_values() {
    let seen = std::sync::Arc::new(std::sync::Mutex::new(vec![]));
    let s2 = seen.clone();
    on_new(move |origin, k| s2.lock().unwrap().push((origin.to_string(), k.to_vec())));
    let mut body = serde_json::json!({"prompt": "IBAN DE89 3704 0044 0532 0130 00 of rui@x.ao"});
    let o = pseudonymize_json(&mut body);
    report("codev", &o);
    let seen = seen.lock().unwrap();
    let last = seen.iter().rev().find(|(o, _)| o == "codev").unwrap();
    assert_eq!(last.1, vec![Kind::Iban, Kind::Email]);
    assert!(known().iter().any(|(k, n)| *k == Kind::Iban && *n >= 1));
}
