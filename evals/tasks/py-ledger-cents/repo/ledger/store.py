from collections import defaultdict


class Ledger:
    def __init__(self, entries=()):
        self.entries = list(entries)

    def add(self, entry):
        self.entries.append(entry)

    def for_account(self, account):
        return Ledger(e for e in self.entries if e.account == account)

    def total(self):
        return sum(e.amount for e in self.entries)

    def by_month(self):
        months = defaultdict(float)
        for e in self.entries:
            months[e.month] += e.amount
        return dict(sorted(months.items()))
