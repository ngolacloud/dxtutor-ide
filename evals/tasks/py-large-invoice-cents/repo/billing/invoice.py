"""Building an invoice from the lines the sales team entered."""

from datetime import date
from decimal import Decimal

from .catalog import UnknownProduct, default_catalog
from .models import Invoice, InvoiceLine
from .money import money
from .pricing import discounts, tax

SELLER_REGION = "AO-LUA"


class InvoiceError(ValueError):
    pass


def build_invoice(number: str, customer, lines, issued: date, catalog=None, seller_region: str = SELLER_REGION) -> Invoice:
    """An invoice: each line priced, discounted and taxed on its own, then the totals as the sum of the lines."""
    if not lines:
        raise InvoiceError(f"{number}: an invoice needs at least one line")
    catalog = catalog or default_catalog()
    inv = Invoice(number=number, customer=customer, issued=issued)
    for i, line in enumerate(lines, 1):
        try:
            product = catalog.get(line.sku)
        except UnknownProduct:
            raise InvoiceError(f"{number} line {i}: unknown SKU {line.sku}") from None
        if line.quantity <= 0:
            raise InvoiceError(f"{number} line {i}: quantity must be positive")
        inv.lines.append(_price_line(product, line, customer, issued, seller_region))
        note = tax.note_for(product.category, customer, seller_region)
        if note and note not in inv.notes:
            inv.notes.append(note)
    inv.net = sum((l.net for l in inv.lines), Decimal("0.00"))
    inv.tax = sum((l.tax for l in inv.lines), Decimal("0.00"))
    inv.total = inv.net + inv.tax
    return inv


def _price_line(product, line, customer, issued, seller_region) -> InvoiceLine:
    amount = money(product.unit_price * line.quantity)
    pct = line.discount_pct + discounts.volume_pct(product.category, line.quantity, customer.business)
    discount = discounts.line_discount(amount, pct)
    net = amount - discount
    rate = tax.rate_for(product.category, customer, issued, seller_region)
    line_tax = tax.tax_for_line(net, rate)
    return InvoiceLine(
        sku=product.sku,
        name=product.name,
        category=product.category,
        quantity=line.quantity,
        unit_price=product.unit_price,
        discount=discount,
        net=net,
        tax_rate=rate,
        tax=line_tax,
        gross=net + line_tax,
    )
