"""Discounts: the percentage on a line, and the volume tiers of the B2B contract."""

from decimal import Decimal

from ..money import money

# (minimum quantity, percent) — the best tier the quantity reaches applies
VOLUME_TIERS = {
    "stationery": [(Decimal("50"), Decimal("5")), (Decimal("200"), Decimal("10"))],
    "electronics": [(Decimal("20"), Decimal("3")), (Decimal("100"), Decimal("6"))],
    "furniture": [(Decimal("10"), Decimal("4"))],
    "cleaning": [(Decimal("24"), Decimal("5"))],
}

MAX_DISCOUNT_PCT = Decimal("40")


def volume_pct(category: str, quantity: Decimal, business: bool) -> Decimal:
    if not business:
        return Decimal("0")
    best = Decimal("0")
    for minimum, pct in VOLUME_TIERS.get(category, []):
        if quantity >= minimum:
            best = max(best, pct)
    return best


def line_discount(amount: Decimal, pct: Decimal) -> Decimal:
    """The discount of a line, in money: `pct` percent of `amount`, to the cent half up."""
    if pct < 0:
        raise ValueError("a discount cannot be negative")
    if pct > MAX_DISCOUNT_PCT:
        raise ValueError(f"a discount above {MAX_DISCOUNT_PCT}% needs a manager (got {pct}%)")
    return money(amount * pct / 100)
