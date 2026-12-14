import unittest

from shop import rates
from shop.pricing import price
from shop.views import render_price


class ShopTest(unittest.TestCase):
    def setUp(self):
        price.cache_clear()
        rates.rate.cache_clear()
        rates.CALLS.clear()

    def test_usd(self):
        self.assertEqual(render_price("kettle", "USD"), "$29.99")

    def test_eur(self):
        self.assertEqual(price("mug", currency="EUR"), 782)

    def test_rates_are_cached(self):
        render_price("mug", "USD")
        render_price("kettle", "USD")
        self.assertEqual(rates.CALLS, ["USD"])
