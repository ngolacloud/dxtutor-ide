from .models import Entry


def parse_line(line: str, number: int = 0) -> Entry:
    """`2026-03-01,cafe,Coffee beans,-12.50` → Entry."""
    parts = [p.strip() for p in line.split(",")]
    if len(parts) != 4:
        raise ValueError(f"line {number}: expected 4 fields, got {len(parts)}")
    date, account, description, amount = parts
    try:
        value = float(amount)
    except ValueError:
        raise ValueError(f"line {number}: bad amount {amount!r}") from None
    return Entry(date, account, description, value)


def parse_lines(lines):
    out = []
    for n, line in enumerate(lines, 1):
        if line.strip() and not line.startswith("#"):
            out.append(parse_line(line, n))
    return out
