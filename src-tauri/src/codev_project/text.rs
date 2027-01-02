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

    // ── the project's start (ADR-0024 N5) ──
    start_over() { en: "this project has no start to go through, or it is over", pt: "este projecto não tem um arranque por fazer, ou já acabou" }
    start_no_adr(path) { en: "{path} is not a decision of this project (docs/adr)", pt: "{path} não é uma decisão deste projecto (docs/adr)" }
    start_stack_first() { en: "accept the decision of the stack first", pt: "aceita primeiro a decisão da stack" }
    start_has_skeleton() { en: "the project already has a skeleton: nothing was written", pt: "o projecto já tem um esqueleto: nada foi escrito" }
    start_no_template(id) { en: "there is no skeleton template \"{id}\"", pt: "não há um modelo de esqueleto «{id}»" }
    start_not_installed(command) {
        en: "the files are written, but the program that installs the dependencies is not on this computer: {command}",
        pt: "os ficheiros estão escritos, mas o programa que instala as dependências não está neste computador: {command}",
    }
    start_install_failed(command, detail) {
        en: "the files are written, but \"{command}\" failed: {detail}",
        pt: "os ficheiros estão escritos, mas «{command}» falhou: {detail}",
    }
    start_before_checks() {
        en: "the checks run last: the stack, the skeleton, the saved checks and the commit come first",
        pt: "as verificações correm no fim: primeiro a stack, o esqueleto, as verificações gravadas e o commit",
    }
    start_checks_changed() {
        en: "the Project's checks changed since they were shown: look at them again",
        pt: "as verificações do Project mudaram desde que foram mostradas: vê-as outra vez",
    }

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
