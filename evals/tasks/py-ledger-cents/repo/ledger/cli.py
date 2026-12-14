import sys

from .parser import parse_lines
from .report import monthly_report
from .store import Ledger


def main(argv=None, stdin=None, stdout=None):
    argv = sys.argv[1:] if argv is None else argv
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout
    if len(argv) != 1:
        stdout.write("usage: ledger ACCOUNT < entries.csv\n")
        return 2
    ledger = Ledger(parse_lines(stdin.read().splitlines()))
    stdout.write(monthly_report(ledger, argv[0]) + "\n")
    return 0
