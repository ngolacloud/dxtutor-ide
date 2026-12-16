import io
import unittest

from ledger.cli import main
from ledger.models import Entry
from ledger.parser import parse_line, parse_lines
from ledger.report import format_money, monthly_report
from ledger.store import Ledger


class CentsAcceptance(unittest.TestCase):
    def test_the_model_holds_int_cents_only(self):
        e = Entry("2026-03-01", "cafe", "x", 1250)
        self.assertEqual(e.amount_cents, 1250)
        self.assertFalse(hasattr(e, "amount"))

    def test_the_parser_reads_the_text_not_a_float(self):
        cases = {"12.5": 1250, "-0.07": -7, "3": 300, "0.10": 10, "1000.30": 100030, "-12.50": -1250, "+4.2": 420}
        for text, cents in cases.items():
            e = parse_line(f"2026-03-01,cafe,x,{text}", 1)
            self.assertEqual(e.amount_cents, cents, text)
            self.assertIsInstance(e.amount_cents, int)

    def test_bad_amounts_name_the_line(self):
        for bad in ["1.005", "", "abc", "1.2.3", "1e3", "nan"]:
            with self.assertRaises(ValueError) as cm:
                parse_line(f"2026-03-01,cafe,x,{bad}", 7)
            self.assertIn("7", str(cm.exception), bad)

    def test_a_thousand_small_entries_add_up_exactly(self):
        lines = [f"2026-03-{1 + i % 28:02d},cafe,coffee,0.10" for i in range(1000)] + ["2026-03-31,cafe,fix,0.30"]
        led = Ledger(parse_lines(lines))
        self.assertEqual(led.total(), 10030)
        self.assertIsInstance(led.total(), int)
        self.assertEqual(led.by_month(), {"2026-03": 10030})
        self.assertIsInstance(led.by_month()["2026-03"], int)

    def test_format_money_keeps_the_look(self):
        self.assertEqual(format_money(-123405), "-1,234.05")
        self.assertEqual(format_money(0), "0.00")
        self.assertEqual(format_money(1250), "12.50")
        self.assertEqual(format_money(-7), "-0.07")
        self.assertEqual(format_money(100030), "1,000.30")
        self.assertEqual(format_money(123456789), "1,234,567.89")

    def test_the_report_and_the_command_line(self):
        lines = [f"2026-03-{1 + i % 28:02d},cafe,coffee,0.10" for i in range(1000)] + ["2026-03-31,cafe,fix,0.30",
                 "2026-04-02,cafe,refund,-0.07", "2026-04-03,bank,fee,9.99"]
        led = Ledger(parse_lines(lines))
        self.assertEqual(monthly_report(led, "cafe"), "cafe\n  2026-03        100.30\n  2026-04         -0.07\n  total          100.23")
        out = io.StringIO()
        self.assertEqual(main(["cafe"], io.StringIO("\n".join(lines) + "\n"), out), 0)
        self.assertEqual(out.getvalue(), "cafe\n  2026-03        100.30\n  2026-04         -0.07\n  total          100.23\n")
