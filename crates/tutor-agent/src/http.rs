//! The HTTP client of this crate (the model providers and MCP), on ureq 3 with ureq 2's behaviour (ADR-0012).
//! `web_fetch` has its own agent (its own resolver: `tools::web`).

/// A response: the status, the headers and the body (ureq 2's `ureq::Response`).
pub(crate) type Resp = ureq::http::Response<ureq::Body>;

/// The settings every agent here shares, as ureq 2 had them: at most 5 redirects, no proxy from the environment
/// (ureq 3 reads it, ureq 2 here did not), TLS with ring, and a 4xx/5xx is a response — the callers read its
/// body (the API's error words) and its headers (retry, quota).
pub(crate) fn config() -> ureq::config::ConfigBuilder<ureq::typestate::AgentScope> {
    ureq::Agent::config_builder()
        .max_redirects(5)
        .proxy(None)
        .http_status_as_error(false)
        .tls_config(tls())
}

/// TLS with ring, as ureq 2 had (ureq 3's default is aws-lc, C built with cmake). rustls 0.23.49 marks ring
/// deprecated for lacking post-quantum key exchange; switching is the owner's call.
#[allow(deprecated)]
pub(crate) fn tls() -> ureq::tls::TlsConfig {
    ureq::tls::TlsConfig::builder()
        .unversioned_rustls_crypto_provider(std::sync::Arc::new(
            rustls::crypto::ring::default_provider(),
        ))
        .build()
}

/// A header of the response as text (ureq 2's `Response::header`).
pub(crate) fn header<'a>(resp: &'a Resp, name: &str) -> Option<&'a str> {
    resp.headers().get(name).and_then(|v| v.to_str().ok())
}

/// The body as text, for an error (ureq 2's `into_string`, at most 10 MB).
pub(crate) fn text(mut resp: Resp) -> String {
    resp.body_mut().read_to_string().unwrap_or_default()
}

/// The response's media type without its parameters, `text/plain` when there is none (ureq 2's `content_type`).
pub(crate) fn content_type(resp: &Resp) -> String {
    header(resp, "content-type")
        .map(|v| v.split(';').next().unwrap_or("").trim().to_string())
        .unwrap_or_else(|| "text/plain".to_string())
}

/// `d` for the whole call, this request only (ureq 2's `Request::timeout`).
pub(crate) fn timed<B>(
    r: ureq::RequestBuilder<B>,
    d: std::time::Duration,
) -> ureq::RequestBuilder<B> {
    r.config().timeout_global(Some(d)).build()
}
