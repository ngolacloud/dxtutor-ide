from dataclasses import dataclass


@dataclass(frozen=True)
class Entry:
    date: str  # YYYY-MM-DD
    account: str
    description: str
    amount: float

    @property
    def month(self) -> str:
        return self.date[:7]
