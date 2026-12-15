import io
import unittest

from ledger.cli import main
from ledger.models import Entry
from ledger.parser import parse_line
from ledger.report import format_money
from ledger.store import Ledger


class LedgerTest(unittest.TestCase):
    def test_parse(self):
        e = parse_line("2026-03-01,cafe,Beans,-12.50", 1)
        self.assertEqual(e.amount_cents, -1250)
        self.assertEqual(e.month, "2026-03")

    def test_total(self):
        led = Ledger([Entry("2026-03-01", "cafe", "a", 125), Entry("2026-04-01", "cafe", "b", 200)])
        self.assertEqual(led.total(), 325)
        self.assertEqual(led.by_month(), {"2026-03": 125, "2026-04": 200})

    def test_format(self):
        self.assertEqual(format_money(-123405), "-1,234.05")

    def test_cli(self):
        out = io.StringIO()
        code = main(["cafe"], io.StringIO("2026-03-01,cafe,a,1.00\n2026-03-02,bank,b,5\n"), out)
        self.assertEqual(code, 0)
        self.assertEqual(out.getvalue(), "cafe\n  2026-03          1.00\n  total            1.00\n")
