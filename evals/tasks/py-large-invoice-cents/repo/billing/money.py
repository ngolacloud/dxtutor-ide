"""Money helpers. The back office keeps money as Decimal and rounds to the cent half up, like accounting."""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

CENT = Decimal("0.01")


def money(value) -> Decimal:
    """A Decimal rounded to the cent, half up (2.345 -> 2.35)."""
    try:
        d = value if isinstance(value, Decimal) else Decimal(str(value))
    except InvalidOperation as e:
        raise ValueError(f"not an amount: {value!r}") from e
    return d.quantize(CENT, rounding=ROUND_HALF_UP)


def parse_amount(text: str) -> Decimal:
    """Reads "1 234,50", "1,234.50" or "1234.5" as 1234.50."""
    t = text.strip().replace(" ", "")
    if "," in t and "." in t:
        if t.rfind(",") > t.rfind("."):
            t = t.replace(".", "").replace(",", ".")
        else:
            t = t.replace(",", "")
    elif "," in t:
        t = t.replace(",", ".")
    return money(t)


def split_evenly(total: Decimal, parts: int) -> list:
    """Splits an amount in `parts` cents-exact shares; the first shares take the leftover cents."""
    if parts <= 0:
        raise ValueError("parts must be positive")
    cents = int((money(total) * 100).to_integral_value())
    base, extra = divmod(cents, parts)
    return [Decimal(base + (1 if i < extra else 0)) / 100 for i in range(parts)]
