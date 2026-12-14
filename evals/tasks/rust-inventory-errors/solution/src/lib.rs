//! Stock of a small warehouse: SKUs, stock levels and orders.

pub mod error;
pub mod order;
pub mod sku;
pub mod stock;

pub use error::Error;
pub use order::{parse_order, place_order, OrderLine};
pub use sku::Sku;
pub use stock::Stock;
