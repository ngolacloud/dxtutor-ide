//! The platform side of the IDE that touches secrets (r23 F4c): the OS keychain and Vault. Tauri-free.

pub mod deploy;
mod http;
pub mod infra;
pub mod keychain;
pub mod logs;
pub mod metrics;
pub mod policy;
pub mod queue;
pub mod review;
pub mod runbook;
pub mod sources;
pub mod vault;
