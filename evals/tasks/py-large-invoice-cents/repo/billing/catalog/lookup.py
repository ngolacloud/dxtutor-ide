"""Finding products by SKU."""

from decimal import Decimal

from ..models import Product
from .products import PRODUCTS


class UnknownProduct(KeyError):
    pass


class Catalog:
    def __init__(self, products):
        self._by_sku = {}
        for p in products:
            if p.sku in self._by_sku:
                raise ValueError(f"duplicate SKU {p.sku}")
            self._by_sku[p.sku] = p

    def get(self, sku: str) -> Product:
        try:
            return self._by_sku[sku.strip().upper()]
        except KeyError:
            raise UnknownProduct(sku) from None

    def search(self, text: str) -> list:
        t = text.lower()
        return sorted((p for p in self._by_sku.values() if t in p.name.lower()), key=lambda p: p.sku)

    def in_category(self, category: str) -> list:
        return sorted((p for p in self._by_sku.values() if p.category == category), key=lambda p: p.sku)

    def __len__(self):
        return len(self._by_sku)


_DEFAULT = None


def default_catalog() -> Catalog:
    global _DEFAULT
    if _DEFAULT is None:
        _DEFAULT = Catalog(Product(s, n, c, Decimal(p), u) for s, n, c, p, u in PRODUCTS)
    return _DEFAULT
