import unittest
from datetime import date
from decimal import Decimal as D

from billing import Customer, Line, build_invoice
from billing.pricing import tax

LUANDA = Customer("C-1", "Loja Kianda", "AO-LUA")
MADRID = Customer("C-9", "Tienda Sol", "ES-MD")
BERLIN = Customer("C-10", "Laden Mitte", "DE-BE")


class CentsAcceptance(unittest.TestCase):
    def test_tax_of_a_line_is_rounded_half_up(self):
        cases = [
            ("4.10", "0.05", "0.21"),
            ("2.50", "0.05", "0.13"),
            ("4.50", "0.21", "0.95"),
            ("3.50", "0.21", "0.74"),
            ("2.50", "0.19", "0.48"),
            ("9.00", "0.065", "0.59"),
            ("13.00", "0.085", "1.11"),
            ("13.50", "0.23", "3.11"),
            ("18.00", "0.14", "2.52"),
            ("0.00", "0.14", "0.00"),
            ("10.00", "0", "0.00"),
        ]
        for net, rate, want in cases:
            with self.subTest(net=net, rate=rate):
                got = tax.tax_for_line(D(net), D(rate))
                self.assertEqual(got, D(want))
                self.assertIsInstance(got, D)

    def test_the_invoices_of_the_issue(self):
        inv = build_invoice("INV-2026-0402", MADRID, [Line("ELE-0001", D("1"))], date(2026, 2, 12))
        self.assertEqual(inv.tax, D("0.95"))
        self.assertEqual(inv.total, D("5.45"))
        inv = build_invoice("INV-2026-0311", LUANDA, [Line("FOO-0001", D("1"), D("10"))], date(2026, 2, 3))
        self.assertEqual(inv.lines[0].net, D("11.70"))
        self.assertEqual(inv.tax, D("0.59"))
        self.assertEqual(inv.total, D("12.29"))

    def test_totals_are_the_sum_of_the_rounded_lines(self):
        lines = [Line("ELE-0001", D("1")), Line("ELE-0001", D("3")), Line("STA-0001", D("1")), Line("FUR-0001", D("1"))]
        inv = build_invoice("INV-X", BERLIN, lines, date(2026, 3, 2))
        self.assertEqual([l.tax for l in inv.lines], [D("0.86"), D("2.57"), D("0.67"), D("4.85")])
        self.assertEqual(inv.tax, sum((l.tax for l in inv.lines), D("0")))
        self.assertEqual(inv.total, inv.net + inv.tax)
        self.assertEqual(inv.total, D("55.95"))


if __name__ == "__main__":
    unittest.main()
