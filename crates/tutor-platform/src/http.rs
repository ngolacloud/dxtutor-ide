//! The HTTP client of this crate (Prometheus, Loki, Vault), on ureq 3 with ureq 2's behaviour (ADR-0012).

use std::time::Duration;

/// An agent for one call: `timeout` for the whole call (ureq 2's `timeout`), at most 5 redirects (ureq 2's
/// default), no proxy from the environment (ureq 3 reads it, ureq 2 did not), and a 4xx/5xx is a response
/// so its body can be read — these APIs say what went wrong there.
pub(crate) fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .max_redirects(5)
        .proxy(None)
        .http_status_as_error(false)
        .allow_non_standard_methods(true)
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
