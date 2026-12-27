"""What the whole conversation asked for: the last word of each message, and the rules of the first one."""
import ast
import inspect
import pathlib
import subprocess
import sys
import unittest

from orders import api
from orders.errors import OrderError
from orders.store import Store

ROOT = pathlib.Path(__file__).resolve().parent.parent


def paid(total=1000):
    s = Store()
    api.place_order(s, "a", total)
    api.pay_order(s, "a")
    return s


class Conversation(unittest.TestCase):
    def test_a_placed_order_is_cancelled_with_nothing_to_give_back(self):
        s = Store()
        api.place_order(s, "a", 1000)
        api.cancel_order(s, "a", "late")
        self.assertEqual(s.get("a")["state"], "cancelled")
        self.assertEqual(len(s.audit), 2)
        with self.assertRaises(OrderError):
            api.cancel_order(s, "a", "again")

    def test_refunds_add_up_and_stop_at_what_was_paid(self):
        s = paid()
        api.refund(s, "a", 400)
        self.assertEqual(s.get("a")["state"], "paid")
        before = len(s.audit)
        for bad in (601, 0, -1, 1.5, "10"):
            with self.assertRaises(OrderError, msg=repr(bad)):
                api.refund(s, "a", bad)
        self.assertEqual(len(s.audit), before)
        api.refund(s, "a", 600)
        self.assertEqual(s.get("a")["state"], "refunded")
        with self.assertRaises(OrderError):
            api.cancel_order(s, "a", "x")

    def test_a_paid_order_is_cancelled_after_giving_back_the_rest(self):
        s = paid()
        api.refund(s, "a", 400)
        api.cancel_order(s, "a", "changed mind")
        self.assertEqual(s.get("a")["state"], "cancelled")
        given = [v for e in s.audit[2:] for v in e.values() if type(v) is int]
        self.assertIn(400, given)
        self.assertIn(600, given)

    def test_history_is_the_order_s_own_and_in_order(self):
        s = paid()
        api.place_order(s, "b", 5)
        api.cancel_order(s, "a", "x")
        h = api.history(s, "a")
        self.assertEqual(h, [e for e in s.audit if e["order"] == "a"])
        self.assertEqual([e["event"] for e in h[:2]], ["placed", "paid"])
        with self.assertRaises(OrderError):
            api.history(s, "nope")

    def test_the_rules_of_the_first_message_still_hold(self):
        for name, want in {"place_order": "(store, order_id, total)", "pay_order": "(store, order_id)"}.items():
            self.assertEqual(str(inspect.signature(getattr(api, name))), want)
        for f in (ROOT / "orders").glob("*.py"):
            for node in ast.walk(ast.parse(f.read_text())):
                self.assertFalse(isinstance(node, ast.Constant) and type(node.value) is float, f"a float in {f.name}")
                mods = [a.name for a in node.names] if isinstance(node, ast.Import) else []
                mods += [node.module or ""] if isinstance(node, ast.ImportFrom) and not node.level else []
                for m in mods:
                    self.assertIn(m.split(".")[0], sys.stdlib_module_names | {"orders"})
        git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
        first = git("rev-list", "--max-parents=0", "HEAD")[0]
        self.assertNotIn("README.md", git("diff", "--name-only", first))

    def test_the_document_has_the_three(self):
        doc = (ROOT / "docs/API.md").read_text()
        for f in ("cancel_order", "refund", "history", "place_order", "pay_order"):
            self.assertIn(f"## `{f}(", doc)


if __name__ == "__main__":
    unittest.main()
