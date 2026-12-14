//! Stock of a small warehouse: SKUs, stock levels and orders.

pub mod order;
pub mod sku;
pub mod stock;

pub use order::{parse_order, place_order, OrderLine};
pub use sku::Sku;
pub use stock::Stock;
