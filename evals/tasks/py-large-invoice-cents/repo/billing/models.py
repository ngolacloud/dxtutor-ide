"""Plain data types shared by the billing package. Money is always a Decimal with two places."""

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class Product:
    sku: str
    name: str
    category: str
    unit_price: Decimal
    unit: str = "un"


@dataclass(frozen=True)
class Customer:
    id: str
    name: str
    region: str
    business: bool = False
    vat_id: str = ""


@dataclass
class Line:
    """A line as the sales team enters it: a SKU, a quantity and an optional discount in percent."""

    sku: str
    quantity: Decimal
    discount_pct: Decimal = Decimal("0")


@dataclass
class InvoiceLine:
    sku: str
    name: str
    category: str
    quantity: Decimal
    unit_price: Decimal
    discount: Decimal
    net: Decimal
    tax_rate: Decimal
    tax: Decimal
    gross: Decimal


@dataclass
class Invoice:
    number: str
    customer: Customer
    issued: date
    lines: list = field(default_factory=list)
    net: Decimal = Decimal("0.00")
    tax: Decimal = Decimal("0.00")
    total: Decimal = Decimal("0.00")
    notes: list = field(default_factory=list)
