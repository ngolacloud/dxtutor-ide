//! What PairCode says to the person (ADR-0023).

tutor_text::texts! {
    not_a_token() { en: "this is not a PairCode token (it starts with dxp_)", pt: "isto não é um token do PairCode (começa por dxp_)" }
    damaged() { en: "the token is damaged — copy it again", pt: "o token está estragado: copia-o outra vez" }
    bad_key_size() { en: "the token key has the wrong size", pt: "a chave do token tem um tamanho errado" }
    ended() { en: "the session has ended", pt: "a sessão acabou" }
    no_one() { en: "no one is connected", pt: "não há ninguém ligado" }
    cannot_listen(why) { en: "cannot listen: {why}", pt: "não consigo ficar à escuta: {why}" }
    expired() { en: "The token expired: nobody joined in time. Share a new one.", pt: "O token expirou: ninguém entrou a tempo. Partilha um novo." }
    used() {
        en: "The guest left and the token was used. For another session, share a new one.",
        pt: "O convidado saiu e o token foi usado. Para outra sessão, partilha um novo.",
    }
    no_address() { en: "no address in the token", pt: "o token não traz nenhum endereço" }
    not_reached(name, at, why) {
        en: "could not reach {name} at {at} — {why}. Both machines must see each other (same network or VPN), or use \"via\" with an address that reaches the host.",
        pt: "não cheguei a {name} em {at} — {why}. As duas máquinas têm de se ver (a mesma rede ou uma VPN), ou usa «via» com um endereço que chegue ao anfitrião.",
    }
    not_accepted() {
        en: "the host did not accept this token (it may be from an older session)",
        pt: "o anfitrião não aceitou este token (pode ser de uma sessão anterior)",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_text_is_in_both_languages() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
