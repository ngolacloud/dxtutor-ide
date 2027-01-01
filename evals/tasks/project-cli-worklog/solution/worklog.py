"""Adds up the minutes of a work log by category."""
import csv
import sys


class BadLog(Exception):
    pass


def totals(rows):
    out = {}
    next(rows, None)
    for row in rows:
        if len(row) != 3:
            raise BadLog(f"line {rows.line_num}: {len(row)} fields instead of 3")
        _, category, minutes = row
        if not (minutes.isascii() and minutes.isdigit()):
            raise BadLog(f"line {rows.line_num}: {minutes!r} is not a whole number of minutes")
        out[category] = out.get(category, 0) + int(minutes)
    return out


def main(argv):
    if len(argv) != 2:
        print("usage: sh run.sh FILE", file=sys.stderr)
        return 2
    try:
        with open(argv[1], newline="", encoding="utf-8") as f:
            t = totals(csv.reader(f))
    except (OSError, BadLog, UnicodeDecodeError) as e:
        print(e, file=sys.stderr)
        return 2
    for category, minutes in sorted(t.items(), key=lambda x: (-x[1], x[0])):
        print(f"{category}: {minutes}")
    print(f"total: {sum(t.values())}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
