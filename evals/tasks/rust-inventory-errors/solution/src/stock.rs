use std::collections::BTreeMap;

use crate::error::Error;
use crate::sku::Sku;

#[derive(Debug, Default, Clone)]
pub struct Stock {
    levels: BTreeMap<Sku, u32>,
}

impl Stock {
    pub fn new() -> Stock {
        Stock::default()
    }

    pub fn receive(&mut self, sku: Sku, quantity: u32) {
        *self.levels.entry(sku).or_insert(0) += quantity;
    }

    pub fn level(&self, sku: &Sku) -> Option<u32> {
        self.levels.get(sku).copied()
    }

    /// Takes `wanted` units out; nothing changes when there are not enough.
    pub fn take(&mut self, sku: &Sku, wanted: u32) -> Result<u32, Error> {
        let left = self.levels.get_mut(sku).ok_or_else(|| Error::UnknownSku(sku.to_string()))?;
        if *left < wanted {
            return Err(Error::OutOfStock { sku: sku.to_string(), wanted, left: *left });
        }
        *left -= wanted;
        Ok(*left)
    }
}
