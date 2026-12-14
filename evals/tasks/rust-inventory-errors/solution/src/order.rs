use crate::error::Error;
use crate::sku::Sku;
use crate::stock::Stock;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OrderLine {
    pub sku: Sku,
    pub quantity: u32,
}

/// One line per item: `ABC-1234 x3`. Blank lines and `#` comments are skipped.
pub fn parse_order(text: &str) -> Result<Vec<OrderLine>, Error> {
    let mut lines = Vec::new();
    for (n, raw) in text.lines().enumerate() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (sku, qty) = line.split_once(" x").unwrap_or((line, "1"));
        let sku = Sku::parse(sku)?;
        let quantity: u32 = qty
            .trim()
            .parse()
            .ok()
            .filter(|q| *q > 0)
            .ok_or_else(|| Error::BadQuantity { line: n + 1, text: qty.trim().to_string() })?;
        lines.push(OrderLine { sku, quantity });
    }
    Ok(lines)
}

/// Takes every line out of the stock, or nothing at all when one cannot be served.
pub fn place_order(stock: &mut Stock, text: &str) -> Result<Vec<OrderLine>, Error> {
    let lines = parse_order(text)?;
    let mut trial = stock.clone();
    for l in &lines {
        trial.take(&l.sku, l.quantity)?;
    }
    *stock = trial;
    Ok(lines)
}
