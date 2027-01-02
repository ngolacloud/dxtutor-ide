//! Why the triage of a request (ADR-0024 N3) says small, product or «not sure», when the rule decides it. The sentence
//! goes after the size in the card, so it has no full stop.

tutor_text::texts! {
    one_thing() {
        en: "it asks for one thing, with no accounts, stored data or outside services",
        pt: "pede uma só coisa, sem contas, dados guardados nem serviços de fora",
    }
    it_has(what) { en: "it has {what}", pt: "tem {what}" }
    small_but(what) { en: "it reads as something small, but it has {what}", pt: "parece pequeno, mas tem {what}" }
    not_said() {
        en: "the request does not say whether it has accounts, stored data or outside services",
        pt: "o pedido não diz se tem contas, dados guardados ou serviços de fora",
    }
    accounts() { en: "accounts or roles", pt: "contas ou papéis" }
    data() { en: "stored data", pt: "dados guardados" }
    services() { en: "outside services", pt: "serviços de fora" }
    areas() { en: "several areas of its own", pt: "várias áreas com vida própria" }

    // ── what the rule looks for in the request ──
    // not shown: each term is one or more words, without accents; `*` at the end of a word takes any ending
    terms_small() {
        en: "cli, script, small, tiny, simple, command line, a function, a library, calculator, converter, utility, algorithm, exercise, kata",
        pt: "pequen*, simples, linha de comando*, uma funcao, uma biblioteca, calculadora, conversor, utilitario, algoritmo, exercicio",
    }
    terms_accounts() {
        en: "account, accounts, users, customers, members, login, roles, admin*, authentication, permissions",
        pt: "contas, utilizadores, usuarios, clientes, papeis, perfis, autenticacao, permissoes",
    }
    terms_data() {
        en: "database, sqlite, postgres*, mysql, mongodb, persist*, its data, lose data, store data, stores data",
        pt: "base de dados, banco de dados, guarda os dados, guardar os dados",
    }
    terms_services() {
        en: "payment*, stripe, paypal, webhook*, oauth, sms, whatsapp, notifications, integrat*",
        pt: "pagamento*, multicaixa, notificacoes, integrac*",
    }
    terms_areas() {
        en: "marketplace, ecommerce, e commerce, online store, online shop, saas, erp, crm, web platform, management system, social network, bookings, invoicing",
        pt: "loja, plataforma, sistema de gestao, rede social, reservas, facturacao",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_text_is_in_both_languages() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
