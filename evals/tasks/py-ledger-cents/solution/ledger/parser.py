import re

from .models import Entry

_AMOUNT = re.compile(r"^([+-]?)(\d+)(?:\.(\d{1,2}))?$")


def parse_cents(text: str, number: int = 0) -> int:
    m = _AMOUNT.match(text)
    if not m:
        raise ValueError(f"line {number}: bad amount {text!r}")
    sign, whole, frac = m.groups()
    cents = int(whole) * 100 + int((frac or "").ljust(2, "0"))
    return -cents if sign == "-" else cents


def parse_line(line: str, number: int = 0) -> Entry:
    """`2026-03-01,cafe,Coffee beans,-12.50` → Entry."""
    parts = [p.strip() for p in line.split(",")]
    if len(parts) != 4:
        raise ValueError(f"line {number}: expected 4 fields, got {len(parts)}")
    date, account, description, amount = parts
    return Entry(date, account, description, parse_cents(amount, number))


def parse_lines(lines):
    out = []
    for n, line in enumerate(lines, 1):
        if line.strip() and not line.startswith("#"):
            out.append(parse_line(line, n))
    return out
