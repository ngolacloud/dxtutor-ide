"""RF-1"""
import csv
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import worklog  # noqa: E402


class Totals(unittest.TestCase):
    def test_adds_by_category(self):
        rows = csv.reader(["date,category,minutes", "d,a,1", "d,a,2"])
        self.assertEqual(worklog.totals(rows), {"a": 3})

    def test_names_the_bad_line(self):
        with self.assertRaisesRegex(worklog.BadLog, "line 2"):
            worklog.totals(csv.reader(["date,category,minutes", "d,a"]))


if __name__ == "__main__":
    unittest.main()
