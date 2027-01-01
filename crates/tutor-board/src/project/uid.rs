//! The issue's stable id (ADR-0022, decision 5): 10 characters that stay with the issue for its whole life.
//!
//! The key (`SHOP-12`) is the name people use, but it is a counter of each machine's store: two machines give the
//! same one to different issues, and an import may change what it names. The id is made once, at random, when the
//! issue is born, and is never made again — a hash of the content would change with every edit. What must find the
//! issue again (a saved session, a worktree, a commit, the audit log, `board.json`) keeps the id with the key.
//!
//! An issue of before the id existed gets one from its key and the moment it was created ([`of_before`]): two
//! machines that share a `board.json` reach the same id for the same issue without talking to each other.

use rusqlite::Connection;

/// Crockford's base 32: no `i`, `l`, `o` or `u`, so an id is read aloud and typed without doubt.
const ALPHABET: &[u8; 32] = b"0123456789abcdefghjkmnpqrstvwxyz";
/// The length of an id (50 bits).
pub const LEN: usize = 10;

fn encode(mut n: u64) -> String {
    (0..LEN)
        .map(|_| {
            let c = ALPHABET[(n & 31) as usize] as char;
            n >>= 5;
            c
        })
        .collect()
}

/// A new id, at random (SQLite's own generator, seeded by the system).
pub(super) fn new(c: &Connection) -> rusqlite::Result<String> {
    c.query_row("SELECT random()", [], |r| r.get::<_, i64>(0))
        .map(|n| encode(n as u64))
}

/// The id of an issue made before ids existed: from what never changes in it. FNV-1a with a final mix — written
/// here because it must give the same id in every version and on every machine.
pub(super) fn of_before(key: &str, created: i64) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in key.bytes().chain([0]).chain(created.to_le_bytes()) {
        h = (h ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3);
    }
    h = (h ^ (h >> 33)).wrapping_mul(0xff51_afd7_ed55_8ccd);
    h = (h ^ (h >> 33)).wrapping_mul(0xc4ce_b9fe_1a85_ec53);
    encode(h ^ (h >> 33))
}

/// Is it an id as this module writes them?
pub fn valid(id: &str) -> bool {
    id.len() == LEN && id.bytes().all(|b| ALPHABET.contains(&b))
}

/// Gives an id to the issues that have none.
pub(super) fn fill(c: &Connection) -> rusqlite::Result<()> {
    let mut st = c.prepare("SELECT root, key, created FROM issues WHERE uid = ''")?;
    let rows: Vec<(String, String, i64)> = st
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (root, key, created) in rows {
        c.execute(
            "UPDATE issues SET uid = ?3 WHERE root = ?1 AND key = ?2",
            rusqlite::params![root, key, of_before(&key, created)],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_id_is_random_and_well_written() {
        let c = Connection::open_in_memory().unwrap();
        let ids: std::collections::BTreeSet<String> = (0..200).map(|_| new(&c).unwrap()).collect();
        assert_eq!(ids.len(), 200);
        assert!(ids.iter().all(|i| valid(i)));
        assert!(!valid("SHOP-12") && !valid("k7f3q9x2mi") && !valid(""));
    }

    /// The value is part of the contract: another version of the app must reach the same one.
    #[test]
    fn an_issue_of_before_gets_the_same_id_on_every_machine() {
        let a = of_before("SHOP-12", 1_763_000_000_000);
        assert_eq!(a, "bf11xk4jt8");
        assert!(valid(&a));
        assert_ne!(a, of_before("SHOP-13", 1_763_000_000_000));
        assert_ne!(a, of_before("SHOP-12", 1_763_000_000_001));
    }
}
