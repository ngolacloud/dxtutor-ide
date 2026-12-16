//! Calendar days and UTC timestamps, without a date library: days are counted from 1970-01-01, timestamps are
//! seconds since the epoch.

pub const SECS_PER_DAY: i64 = 86_400;

/// A calendar day (UTC).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Day(pub i64);

impl Day {
    pub fn from_ymd(y: i64, m: u32, d: u32) -> Option<Day> {
        if !(1..=12).contains(&m) || d == 0 || d > days_in_month(y, m) {
            return None;
        }
        Some(Day(days_from_civil(y, m, d)))
    }

    /// The first second of the day.
    pub fn start(self) -> i64 {
        self.0 * SECS_PER_DAY
    }

    pub fn next(self) -> Day {
        Day(self.0 + 1)
    }

    pub fn ymd(self) -> (i64, u32, u32) {
        civil_from_days(self.0)
    }

    /// The day a timestamp falls on.
    pub fn of(ts: i64) -> Day {
        Day(ts.div_euclid(SECS_PER_DAY))
    }
}

impl std::fmt::Display for Day {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (y, m, d) = self.ymd();
        write!(f, "{y:04}-{m:02}-{d:02}")
    }
}

pub fn is_leap(y: i64) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

pub fn days_in_month(y: i64, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap(y) => 29,
        2 => 28,
        _ => 0,
    }
}

/// Howard Hinnant's `days_from_civil`.
pub fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = m as i64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Howard Hinnant's `civil_from_days`.
pub fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// `YYYY-MM-DD`.
pub fn parse_day(s: &str) -> Option<Day> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i64 = s[0..4].parse().ok()?;
    let m: u32 = s[5..7].parse().ok()?;
    let d: u32 = s[8..10].parse().ok()?;
    Day::from_ymd(y, m, d)
}

/// `YYYY-MM-DDTHH:MM:SS`, with optional fractional seconds (dropped), and `Z` or an offset `+HH:MM`/`-HH:MM`.
/// A space may stand for the `T`. Returns seconds since the epoch, UTC.
pub fn parse_timestamp(s: &str) -> Option<i64> {
    if s.len() < 19 {
        return None;
    }
    let day = parse_day(&s[0..10])?;
    let sep = s.as_bytes()[10];
    if sep != b'T' && sep != b' ' {
        return None;
    }
    let hms = &s[11..19];
    let hb = hms.as_bytes();
    if hb[2] != b':' || hb[5] != b':' {
        return None;
    }
    let h: i64 = hms[0..2].parse().ok()?;
    let mi: i64 = hms[3..5].parse().ok()?;
    let se: i64 = hms[6..8].parse().ok()?;
    if h > 23 || mi > 59 || se > 60 {
        return None;
    }
    let mut rest = &s[19..];
    if let Some(frac) = rest.strip_prefix('.') {
        let n = frac.bytes().take_while(|c| c.is_ascii_digit()).count();
        if n == 0 {
            return None;
        }
        rest = &frac[n..];
    }
    let offset = match rest {
        "Z" | "z" | "" => 0,
        _ => {
            let sign = match rest.as_bytes()[0] {
                b'+' => 1,
                b'-' => -1,
                _ => return None,
            };
            let o = &rest[1..];
            if o.len() != 5 || o.as_bytes()[2] != b':' {
                return None;
            }
            let oh: i64 = o[0..2].parse().ok()?;
            let om: i64 = o[3..5].parse().ok()?;
            sign * (oh * 3600 + om * 60)
        }
    };
    Some(day.start() + h * 3600 + mi * 60 + se - offset)
}

/// `YYYY-MM-DDTHH:MM:SSZ`.
pub fn format_timestamp(ts: i64) -> String {
    let day = Day::of(ts);
    let s = ts - day.start();
    format!("{day}T{:02}:{:02}:{:02}Z", s / 3600, s % 3600 / 60, s % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips() {
        for z in [-1000, 0, 1, 19_000, 20_513, 2_932_896] {
            let (y, m, d) = civil_from_days(z);
            assert_eq!(days_from_civil(y, m, d), z);
        }
        assert_eq!(parse_day("2026-03-04").unwrap().to_string(), "2026-03-04");
        assert!(parse_day("2026-02-29").is_none());
        assert!(parse_day("2024-02-29").is_some());
    }

    #[test]
    fn timestamps() {
        let t = parse_timestamp("2026-03-04T10:15:30Z").unwrap();
        assert_eq!(format_timestamp(t), "2026-03-04T10:15:30Z");
        assert_eq!(parse_timestamp("2026-03-04T11:15:30+01:00"), Some(t));
        assert_eq!(parse_timestamp("2026-03-04 10:15:30.250Z"), Some(t));
        assert!(parse_timestamp("2026-03-04T25:00:00Z").is_none());
    }
}
