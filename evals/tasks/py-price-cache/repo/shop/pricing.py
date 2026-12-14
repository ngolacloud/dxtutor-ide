"""Prices in the customer's currency, in minor units (rounded half up)."""

from .cache import memoize
from .catalog import base_price
from .rates import rate


@memoize(ttl=300)
def price(product_id, currency="USD"):
    cents = base_price(product_id)
    return int(cents * rate(currency) + 0.5)
