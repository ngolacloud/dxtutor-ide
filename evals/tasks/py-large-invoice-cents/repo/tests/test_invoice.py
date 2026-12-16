import unittest
from datetime import date
from decimal import Decimal as D

from billing import Customer, InvoiceError, Line, build_invoice
from billing.formatting import render
from billing.money import money, parse_amount, split_evenly
from billing.pricing import tax

LUANDA = Customer("C-1", "Loja Kianda", "AO-LUA")
LISBON_B2B = Customer("C-2", "Papelaria Lda", "PT-11", business=True, vat_id="PT500000000")
BERLIN_B2B = Customer("C-3", "Buero GmbH", "DE-BE", business=True, vat_id="DE123456789")


class InvoiceTest(unittest.TestCase):
    def test_a_simple_invoice(self):
        inv = build_invoice("INV-1", LUANDA, [Line("ELE-0002", D("1"))], date(2026, 3, 2))
        self.assertEqual(inv.net, D("18.00"))
        self.assertEqual(inv.tax, D("2.52"))
        self.assertEqual(inv.total, D("20.52"))

    def test_reduced_rate_for_food(self):
        inv = build_invoice("INV-2", LUANDA, [Line("FOO-0001", D("2"))], date(2026, 3, 2))
        self.assertEqual(inv.lines[0].tax_rate, D("0.05"))
        self.assertEqual(inv.tax, D("1.30"))

    def test_books_are_exempt_in_angola(self):
        inv = build_invoice("INV-3", LUANDA, [Line("BOO-0001", D("1"))], date(2026, 3, 2))
        self.assertEqual(inv.tax, D("0.00"))
        self.assertIn("Exempt (books)", inv.notes)

    def test_reverse_charge_between_eu_businesses(self):
        inv = build_invoice("INV-4", BERLIN_B2B, [Line("ELE-0002", D("2"))], date(2026, 3, 2), seller_region="PT-11")
        self.assertEqual(inv.tax, D("0.00"))
        self.assertEqual(inv.notes, ["Reverse charge: VAT due by the customer"])

    def test_a_discount_and_the_volume_tier(self):
        inv = build_invoice("INV-5", LISBON_B2B, [Line("STA-0002", D("60"), D("2"))], date(2026, 3, 2), seller_region="PT-11")
        line = inv.lines[0]
        self.assertEqual(line.discount, D("5.25"))
        self.assertEqual(line.net, D("69.75"))
        self.assertEqual(line.tax, D("16.04"))

    def test_the_rate_of_the_day(self):
        self.assertEqual(tax.region("CH-ZH").standard_on(date(2023, 12, 31)), D("0.077"))
        self.assertEqual(tax.region("CH-ZH").standard_on(date(2024, 1, 1)), D("0.081"))

    def test_errors(self):
        with self.assertRaises(InvoiceError):
            build_invoice("INV-6", LUANDA, [], date(2026, 3, 2))
        with self.assertRaises(InvoiceError):
            build_invoice("INV-7", LUANDA, [Line("NOPE-1", D("1"))], date(2026, 3, 2))

    def test_the_table_is_sound(self):
        self.assertEqual(tax.validate_table(), [])

    def test_render(self):
        inv = build_invoice("INV-8", LUANDA, [Line("ELE-0002", D("1"))], date(2026, 3, 2))
        text = render(inv)
        self.assertIn("Invoice INV-8", text)
        self.assertIn("14%", text)


class MoneyTest(unittest.TestCase):
    def test_money(self):
        self.assertEqual(money("2.345"), D("2.35"))
        self.assertEqual(parse_amount("1 234,50"), D("1234.50"))
        self.assertEqual(parse_amount("1,234.5"), D("1234.50"))
        self.assertEqual(split_evenly(D("10.00"), 3), [D("3.34"), D("3.33"), D("3.33")])


if __name__ == "__main__":
    unittest.main()
