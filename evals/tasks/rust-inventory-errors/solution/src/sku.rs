use std::fmt;

use crate::error::Error;

/// A SKU: three upper-case letters, a dash and four digits (`ABC-1234`).
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Sku(String);

impl Sku {
    pub fn parse(text: &str) -> Result<Sku, Error> {
        let t = text.trim();
        let ok = t.len() == 8
            && t[..3].chars().all(|c| c.is_ascii_uppercase())
            && &t[3..4] == "-"
            && t[4..].chars().all(|c| c.is_ascii_digit());
        if ok {
            Ok(Sku(t.to_string()))
        } else {
            Err(Error::BadSku(t.to_string()))
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for Sku {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
