import unittest

from orders.api import pay_order, place_order
from orders.errors import OrderError
from orders.store import Store


class Api(unittest.TestCase):
    def test_place_and_pay(self):
        s = Store()
        place_order(s, "a", 1000)
        self.assertEqual(pay_order(s, "a")["state"], "paid")
        with self.assertRaises(OrderError):
            pay_order(s, "a")
        self.assertEqual([e["event"] for e in s.audit], ["placed", "paid"])


if __name__ == "__main__":
    unittest.main()
