"""Back-office reports over a list of invoices."""

from collections import defaultdict
from decimal import Decimal

from .pricing.tax import summarize


def tax_by_rate(invoices) -> list:
    lines = [l for inv in invoices for l in inv.lines]
    return summarize(lines)


def revenue_by_category(invoices) -> dict:
    out = defaultdict(lambda: Decimal("0.00"))
    for inv in invoices:
        for l in inv.lines:
            out[l.category] += l.net
    return dict(sorted(out.items()))


def revenue_by_month(invoices) -> dict:
    out = defaultdict(lambda: Decimal("0.00"))
    for inv in invoices:
        out[inv.issued.strftime("%Y-%m")] += inv.net
    return dict(sorted(out.items()))


def top_customers(invoices, n: int = 10) -> list:
    out = defaultdict(lambda: Decimal("0.00"))
    names = {}
    for inv in invoices:
        out[inv.customer.id] += inv.total
        names[inv.customer.id] = inv.customer.name
    ranked = sorted(out.items(), key=lambda kv: (-kv[1], kv[0]))
    return [(cid, names[cid], total) for cid, total in ranked[:n]]


def discount_given(invoices) -> Decimal:
    return sum((l.discount for inv in invoices for l in inv.lines), Decimal("0.00"))
