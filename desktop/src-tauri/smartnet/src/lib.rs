//! `fjell-smartnet`: den ene nettforbindelsen til skyanalysen (docs/v1/SMARTSOK.md).
//!
//! Grensesnitt: `post_messages(key, body)`. Adressen er en konstant, ikke en parameter: crate-en kan ikke brukes til å
//! sende noe til noen andre. Ingen logging, ingen tilstand. `key` skrives aldri ut (feiltypene har ingen tekst).
//! Kalles bare fra skallets bakgrunnsjobb etter at brukeren har slått på funksjonen og gitt samtykke.

use std::time::Duration;

/// Messages API hos Anthropic. Eneste adresse crate-en kan nå.
pub const ENDPOINT: &str = "https://api.anthropic.com/v1/messages";
/// API-versjon (header `anthropic-version`).
pub const API_VERSION: &str = "2026-10-21";
const TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetError {
    /// Ingen forbindelse eller tidsavbrudd.
    Offline,
    /// Alt annet (TLS, lesing av svaret).
    Other,
}

/// Installerer rustls-leverandøren én gang (samme valg som `tauri-plugin-updater`).
fn tls_init() {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
}

/// Sender `body` (JSON) til `ENDPOINT` og gir (HTTP-status, svartekst).
pub fn post_messages(key: &str, body: &str) -> Result<(u16, String), NetError> {
    tls_init();
    let client = reqwest::blocking::Client::builder()
        .timeout(TIMEOUT)
        .https_only(true)
        // Ingen omdirigering: `x-api-key` skal aldri følge med til en annen vert.
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("fjell")
        .build()
        .map_err(|_| NetError::Other)?;
    let resp = client
        .post(ENDPOINT)
        .header("x-api-key", key)
        .header("anthropic-version", API_VERSION)
        .header("content-type", "application/json")
        .body(body.to_string())
        .send()
        .map_err(|e| {
            if e.is_timeout() || e.is_connect() {
                NetError::Offline
            } else {
                NetError::Other
            }
        })?;
    let status = resp.status().as_u16();
    let text = resp.text().map_err(|_| NetError::Other)?;
    Ok((status, text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_is_fixed_https_anthropic() {
        assert_eq!(ENDPOINT, "https://api.anthropic.com/v1/messages");
    }
}
