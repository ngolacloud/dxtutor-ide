from dataclasses import dataclass


@dataclass(frozen=True)
class Entry:
    date: str  # YYYY-MM-DD
    account: str
    description: str
    amount_cents: int

    @property
    def month(self) -> str:
        return self.date[:7]
