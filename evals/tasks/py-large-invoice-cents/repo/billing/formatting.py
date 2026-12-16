"""The invoice as text, for the PDF renderer and the e-mail."""

from .pricing.tax import describe_rate, summarize


def _amount(d) -> str:
    return f"{d:,.2f}"


def render(inv) -> str:
    out = [f"Invoice {inv.number}", f"Date: {inv.issued.isoformat()}", f"Customer: {inv.customer.name} ({inv.customer.region})", ""]
    out.append(f"{'SKU':<10} {'Item':<28} {'Qty':>6} {'Price':>9} {'Net':>10} {'Tax':>7} {'':>8}")
    for l in inv.lines:
        out.append(
            f"{l.sku:<10} {l.name[:28]:<28} {l.quantity:>6} {_amount(l.unit_price):>9} {_amount(l.net):>10} "
            f"{describe_rate(l.tax_rate):>7} {_amount(l.tax):>8}"
        )
    out.append("")
    for rate, net, tax in summarize(inv.lines):
        out.append(f"  {describe_rate(rate):>8} on {_amount(net):>12}: {_amount(tax):>10}")
    out.append(f"{'Net':>60} {_amount(inv.net):>12}")
    out.append(f"{'Tax':>60} {_amount(inv.tax):>12}")
    out.append(f"{'Total':>60} {_amount(inv.total):>12}")
    for n in inv.notes:
        out.append(f"* {n}")
    return "\n".join(out)
