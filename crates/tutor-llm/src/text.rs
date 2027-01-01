//! What the hints and the plans say to the person when the model does not answer (ADR-0023).

tutor_text::texts! {
    api_unreadable(why) { en: "the API gave an unreadable answer: {why}", pt: "resposta ilegível da API: {why}" }
    api_http(code, why) { en: "the API answered HTTP {code}: {why}", pt: "a API devolveu HTTP {code}: {why}" }
    api_network(why) { en: "no network connection to the API: {why}", pt: "falha de rede ao contactar a API: {why}" }
    plan_empty() { en: "the plan it gave had no step to use", pt: "o plano devolvido não continha passos utilizáveis" }
    unknown_error() { en: "unknown error", pt: "erro desconhecido" }
    hint_refused(why) { en: "the hint API refused the request: {why}", pt: "a API de dicas recusou o pedido: {why}" }
    no_content() { en: "the API answered without a `content` block", pt: "resposta da API sem bloco `content`" }
    no_hint_text(stop) { en: "the hint API gave no text (stop_reason: {stop})", pt: "a API de dicas não devolveu texto (stop_reason: {stop})" }
    hints_off(key, model, level, entry) {
        en: "Hints by LLM are not available (the environment variable `{key}` is not set). Set it to turn them on, and choose the model with `{model}` if you want.\n\nMeanwhile, a general hint (level {level}): read the instructions of the phase again slowly, isolate what `{entry}` has to return, and start with the simplest cases of the tests before you think of the general one.",
        pt: "As dicas por LLM estão indisponíveis (não está definida a variável de ambiente `{key}`). Define-a para as activar — opcionalmente escolhe o modelo com `{model}`.\n\nEntretanto, uma pista genérica (nível {level}): relê com calma as instruções da fase, isola o que `{entry}` tem de devolver, e começa pelos casos mais simples dos testes antes de pensar no caso geral.",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_text_is_in_both_languages() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
