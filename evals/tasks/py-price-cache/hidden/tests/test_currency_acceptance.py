import unittest

from shop import rates
from shop.cache import memoize
from shop.pricing import price
from shop.views import render_price


class CurrencyAcceptance(unittest.TestCase):
    def setUp(self):
        price.cache_clear()
        rates.rate.cache_clear()
        rates.CALLS.clear()

    def test_lisbon_then_luanda(self):
        self.assertEqual(render_price("kettle", "EUR"), "€27.59")
        self.assertEqual(render_price("kettle", "USD"), "$29.99")
        self.assertEqual(render_price("kettle", "AOA"), "Kz27365.88")
        self.assertEqual(render_price("kettle", "EUR"), "€27.59")

    def test_the_rates_stay_cached(self):
        for _ in range(3):
            for cur in ("USD", "EUR", "AOA"):
                for p in ("kettle", "mug", "teapot"):
                    render_price(p, cur)
        self.assertEqual(sorted(rates.CALLS), ["AOA", "EUR", "USD"])

    def test_keyword_and_positional_calls_agree(self):
        self.assertEqual(price("mug", "EUR"), price("mug", currency="EUR"))
        self.assertEqual(price("mug", currency="EUR"), 782)
        self.assertEqual(price("mug"), 850)

    def test_the_memoizer_tells_keywords_apart(self):
        now = [0.0]
        calls = []

        @memoize(ttl=10, clock=lambda: now[0])
        def f(a, b=0, *, c=0):
            calls.append((a, b, c))
            return (a, b, c)

        self.assertEqual(f(1, c=2), (1, 0, 2))
        self.assertEqual(f(1, c=3), (1, 0, 3))
        self.assertEqual(f(1, b=5, c=3), (1, 5, 3))
        self.assertEqual(f(1, c=3, b=5), (1, 5, 3))
        self.assertEqual(len(calls), 3)
        now[0] = 11.0
        f(1, c=2)
        self.assertEqual(len(calls), 4)
