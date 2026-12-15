"""What the product page shows."""

from .pricing import price

SYMBOLS = {"USD": "$", "EUR": "€", "AOA": "Kz"}


def render_price(product_id, currency):
    minor = price(product_id, currency=currency)
    return f"{SYMBOLS[currency]}{minor // 100}.{minor % 100:02d}"
