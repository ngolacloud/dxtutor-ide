//! Reading a log: `<timestamp> <LEVEL> <service> <message>`, where the message may hold `key=value` pairs
//! (a value with spaces is quoted: `user="Ana Silva"`).

use crate::date::parse_timestamp;
use crate::model::Entry;
use crate::query::level_from_name;

pub struct Parsed {
    pub entries: Vec<Entry>,
    /// Lines that are not entries (blank lines and comments do not count).
    pub skipped: usize,
}

pub fn parse_log(text: &str) -> Parsed {
    let mut entries = Vec::new();
    let mut skipped = 0;
    for (i, line) in text.lines().enumerate() {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        match parse_line(t, i + 1) {
            Some(e) => entries.push(e),
            None => skipped += 1,
        }
    }
    Parsed { entries, skipped }
}

pub fn parse_line(line: &str, number: usize) -> Option<Entry> {
    let mut it = line.splitn(4, char::is_whitespace);
    let ts = parse_timestamp(it.next()?)?;
    let level = level_from_name(it.next()?)?;
    let service = it.next()?.to_string();
    if service.is_empty() {
        return None;
    }
    let message = it.next().unwrap_or("").trim().to_string();
    let fields = fields_of(&message);
    Some(Entry {
        ts,
        level,
        service,
        message,
        fields,
        line: number,
    })
}

/// The `key=value` pairs of a message. A key is letters, digits, `_`, `.` or `-`; a quoted value may hold spaces.
pub fn fields_of(message: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let b = message.as_bytes();
    let mut i = 0;
    while i < b.len() {
        while i < b.len() && b[i] == b' ' {
            i += 1;
        }
        let start = i;
        while i < b.len() && (b[i].is_ascii_alphanumeric() || b"_.-".contains(&b[i])) {
            i += 1;
        }
        if i > start && i < b.len() && b[i] == b'=' {
            let key = &message[start..i];
            i += 1;
            let value = if i < b.len() && b[i] == b'"' {
                let vstart = i + 1;
                let mut j = vstart;
                while j < b.len() && b[j] != b'"' {
                    j += 1;
                }
                let v = &message[vstart..j.min(b.len())];
                i = (j + 1).min(b.len());
                v
            } else {
                let vstart = i;
                while i < b.len() && b[i] != b' ' {
                    i += 1;
                }
                &message[vstart..i]
            };
            out.push((key.to_string(), value.to_string()));
        } else {
            while i < b.len() && b[i] != b' ' {
                i += 1;
            }
        }
    }
    out
}
