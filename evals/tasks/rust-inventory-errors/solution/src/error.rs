use std::fmt;

/// Every way the inventory can refuse something.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    BadSku(String),
    BadQuantity { line: usize, text: String },
    UnknownSku(String),
    OutOfStock { sku: String, wanted: u32, left: u32 },
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::BadSku(t) => write!(f, "bad SKU {t:?}: expected ABC-1234"),
            Error::BadQuantity { line, text } => write!(f, "line {line}: bad quantity {text:?}"),
            Error::UnknownSku(s) => write!(f, "unknown SKU {s}"),
            Error::OutOfStock { sku, wanted, left } => write!(f, "out of stock: {sku} wanted {wanted}, {left} left"),
        }
    }
}

impl std::error::Error for Error {}
