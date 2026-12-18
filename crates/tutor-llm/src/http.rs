//! The HTTP client of this crate (the assistant, the tutor, the gateway's route list), on ureq 3 with
//! ureq 2's behaviour (ADR-0012).

use std::time::Duration;

/// An agent with ureq 2's behaviour: `timeout` for the whole call, the answer's body included (ureq 2's
/// `timeout`; `None`: no limit, as ureq 2 had without one), at most 5 redirects, no proxy from the environment
/// (ureq 3 reads it, ureq 2 did not here), and a 4xx/5xx is a response so [`sent`] can read what it says.
pub(crate) fn agent(timeout: Option<Duration>) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(timeout)
        .max_redirects(5)
        .proxy(None)
        .http_status_as_error(false)
        .tls_config(tls())
        .build()
        .into()
}

/// TLS with ring, as ureq 2 had (ureq 3's default is aws-lc, C built with cmake). rustls 0.23.49 marks ring
/// deprecated for lacking post-quantum key exchange; switching is the owner's call.
#[allow(deprecated)]
fn tls() -> ureq::tls::TlsConfig {
    ureq::tls::TlsConfig::builder()
        .unversioned_rustls_crypto_provider(std::sync::Arc::new(
            rustls::crypto::ring::default_provider(),
        ))
        .build()
}

/// ureq 2's two failures: the server answered an error (the code and what it said), or it was not reached.
pub(crate) enum Failure {
    Status(u16, String),
    Transport(ureq::Error),
}

/// The answer, or the failure as ureq 2 told it apart.
pub(crate) fn sent(
    r: Result<ureq::http::Response<ureq::Body>, ureq::Error>,
) -> Result<ureq::http::Response<ureq::Body>, Failure> {
    let mut resp = r.map_err(Failure::Transport)?;
    let code = resp.status().as_u16();
    if code >= 400 {
        let said = resp.body_mut().read_to_string().unwrap_or_default();
        return Err(Failure::Status(code, said));
    }
    Ok(resp)
}

/// `send_compact(&body)`: sends `body` as compact JSON, as ureq 2's `send_json` did — ureq 3's pretty-prints it,
/// which only makes the request bigger (a prompt carries whole files). The content type is `application/json`,
/// as ureq 2 set it.
pub(crate) trait SendCompact {
    fn send_compact(
        self,
        body: &serde_json::Value,
    ) -> Result<ureq::http::Response<ureq::Body>, ureq::Error>;
}

impl SendCompact for ureq::RequestBuilder<ureq::typestate::WithBody> {
    fn send_compact(
        self,
        body: &serde_json::Value,
    ) -> Result<ureq::http::Response<ureq::Body>, ureq::Error> {
        let bytes = serde_json::to_vec(body)?;
        self.content_type("application/json").send(&bytes[..])
    }
}
