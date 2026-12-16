"""Taxes (VAT / IVA) by region.

The table holds, for each region, the history of the standard and the reduced rate (date the rate starts, rate),
the categories that are exempt, and whether B2B sales from another region are reverse charged (the buyer pays the
tax, the invoice shows 0%). Rates come from the finance team's spreadsheet; keep the history, never edit a past
rate: invoices are recomputed for audits with the rate of the day they were issued.
"""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

# categories taxed at the reduced rate wherever the region has one
REDUCED_CATEGORIES = ("food", "books", "seeds", "medicine")

REGIONS = {
    "AO-LUA": {
        "name": "Luanda",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07"), ("2023-01-01", "0.05")],
        "exempt": ("books", "medicine"),
        "reverse_charge": False,
    },
    "AO-BGO": {
        "name": "Bengo",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07"), ("2023-01-01", "0.05")],
        "exempt": ("books", "medicine"),
        "reverse_charge": False,
    },
    "AO-BGU": {
        "name": "Benguela",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07"), ("2023-01-01", "0.05")],
        "exempt": ("books", "medicine"),
        "reverse_charge": False,
    },
    "AO-HUA": {
        "name": "Huambo",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07"), ("2023-01-01", "0.05")],
        "exempt": ("books", "medicine", "seeds"),
        "reverse_charge": False,
    },
    "AO-HUI": {
        "name": "Huila",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07"), ("2023-01-01", "0.05")],
        "exempt": ("books", "medicine", "seeds"),
        "reverse_charge": False,
    },
    "AO-CAB": {
        "name": "Cabinda",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07")],
        "exempt": ("books", "medicine"),
        "reverse_charge": False,
    },
    "AO-NAM": {
        "name": "Namibe",
        "standard": [("2019-10-01", "0.14")],
        "reduced": [("2019-10-01", "0.07")],
        "exempt": ("books", "medicine"),
        "reverse_charge": False,
    },
    "PT-11": {
        "name": "Lisboa",
        "standard": [("2011-01-01", "0.23")],
        "reduced": [("2011-01-01", "0.06")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "PT-13": {
        "name": "Porto",
        "standard": [("2011-01-01", "0.23")],
        "reduced": [("2011-01-01", "0.06")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "PT-20": {
        "name": "Acores",
        "standard": [("2011-01-01", "0.18"), ("2024-07-01", "0.16")],
        "reduced": [("2011-01-01", "0.04")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "PT-30": {
        "name": "Madeira",
        "standard": [("2011-01-01", "0.22")],
        "reduced": [("2011-01-01", "0.05")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "ES-MD": {
        "name": "Madrid",
        "standard": [("2012-09-01", "0.21")],
        "reduced": [("2012-09-01", "0.10")],
        "exempt": ("medicine", "books"),
        "reverse_charge": True,
    },
    "ES-CT": {
        "name": "Catalunya",
        "standard": [("2012-09-01", "0.21")],
        "reduced": [("2012-09-01", "0.10")],
        "exempt": ("medicine", "books"),
        "reverse_charge": True,
    },
    "ES-CN": {
        "name": "Canarias",
        "standard": [("2012-09-01", "0.07")],
        "reduced": [("2012-09-01", "0.03")],
        "exempt": ("medicine", "books", "food"),
        "reverse_charge": True,
    },
    "DE-BE": {
        "name": "Berlin",
        "standard": [("2007-01-01", "0.19")],
        "reduced": [("2007-01-01", "0.07")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "DE-BY": {
        "name": "Bayern",
        "standard": [("2007-01-01", "0.19")],
        "reduced": [("2007-01-01", "0.07")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "DE-HH": {
        "name": "Hamburg",
        "standard": [("2007-01-01", "0.19")],
        "reduced": [("2007-01-01", "0.07")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "FR-IDF": {
        "name": "Ile-de-France",
        "standard": [("2014-01-01", "0.20")],
        "reduced": [("2014-01-01", "0.055")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "FR-COR": {
        "name": "Corse",
        "standard": [("2014-01-01", "0.20")],
        "reduced": [("2014-01-01", "0.021")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "NL-NH": {
        "name": "Noord-Holland",
        "standard": [("2012-10-01", "0.21")],
        "reduced": [("2019-01-01", "0.09")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "BE-BRU": {
        "name": "Bruxelles",
        "standard": [("1996-01-01", "0.21")],
        "reduced": [("1996-01-01", "0.06")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "LU-01": {
        "name": "Luxembourg",
        "standard": [("2015-01-01", "0.17")],
        "reduced": [("2015-01-01", "0.08")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "IE-D": {
        "name": "Dublin",
        "standard": [("2012-01-01", "0.23")],
        "reduced": [("2012-01-01", "0.135")],
        "exempt": ("medicine", "books"),
        "reverse_charge": True,
    },
    "IT-RM": {
        "name": "Roma",
        "standard": [("2013-10-01", "0.22")],
        "reduced": [("2013-10-01", "0.10")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "IT-MI": {
        "name": "Milano",
        "standard": [("2013-10-01", "0.22")],
        "reduced": [("2013-10-01", "0.10")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "MZ-MPM": {
        "name": "Maputo",
        "standard": [("2023-01-01", "0.16")],
        "reduced": [("2023-01-01", "0.05")],
        "exempt": ("books", "medicine", "food"),
        "reverse_charge": False,
    },
    "MZ-S": {
        "name": "Sofala",
        "standard": [("2023-01-01", "0.16")],
        "reduced": [("2023-01-01", "0.05")],
        "exempt": ("books", "medicine", "food"),
        "reverse_charge": False,
    },
    "CV-PR": {
        "name": "Praia",
        "standard": [("2015-01-01", "0.15")],
        "reduced": [("2015-01-01", "0.08")],
        "exempt": ("medicine",),
        "reverse_charge": False,
    },
    "ST-01": {
        "name": "Agua Grande",
        "standard": [("2022-01-01", "0.15")],
        "reduced": [("2022-01-01", "0.075")],
        "exempt": ("medicine", "food"),
        "reverse_charge": False,
    },
    "BR-SP": {
        "name": "Sao Paulo",
        "standard": [("2018-01-01", "0.18")],
        "reduced": [("2018-01-01", "0.07")],
        "exempt": ("books",),
        "reverse_charge": False,
    },
    "BR-RJ": {
        "name": "Rio de Janeiro",
        "standard": [("2018-01-01", "0.20")],
        "reduced": [("2018-01-01", "0.07")],
        "exempt": ("books",),
        "reverse_charge": False,
    },
    "ZA-GP": {
        "name": "Gauteng",
        "standard": [("2018-04-01", "0.15")],
        "reduced": [("2018-04-01", "0.15")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "ZA-WC": {
        "name": "Western Cape",
        "standard": [("2018-04-01", "0.15")],
        "reduced": [("2018-04-01", "0.15")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "NA-KH": {
        "name": "Khomas",
        "standard": [("2015-04-01", "0.15")],
        "reduced": [("2015-04-01", "0.15")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "CA-ON": {
        "name": "Ontario",
        "standard": [("2010-07-01", "0.13")],
        "reduced": [("2010-07-01", "0.05")],
        "exempt": ("food", "medicine", "books"),
        "reverse_charge": False,
    },
    "CA-QC": {
        "name": "Quebec",
        "standard": [("2013-01-01", "0.14975")],
        "reduced": [("2013-01-01", "0.05")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "US-NY": {
        "name": "New York",
        "standard": [("2005-06-01", "0.08875")],
        "reduced": [("2005-06-01", "0.04")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "US-CA": {
        "name": "California",
        "standard": [("2017-01-01", "0.0725")],
        "reduced": [("2017-01-01", "0.0725")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "US-WA": {
        "name": "Washington",
        "standard": [("2010-01-01", "0.065")],
        "reduced": [("2010-01-01", "0.065")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "US-TX": {
        "name": "Texas",
        "standard": [("2010-01-01", "0.0625")],
        "reduced": [("2010-01-01", "0.0625")],
        "exempt": ("food", "medicine"),
        "reverse_charge": False,
    },
    "GB-LND": {
        "name": "London",
        "standard": [("2011-01-04", "0.20")],
        "reduced": [("2011-01-04", "0.05")],
        "exempt": ("books", "food", "medicine"),
        "reverse_charge": False,
    },
    "CH-ZH": {
        "name": "Zurich",
        "standard": [("2018-01-01", "0.077"), ("2024-01-01", "0.081")],
        "reduced": [("2018-01-01", "0.025"), ("2024-01-01", "0.026")],
        "exempt": ("medicine",),
        "reverse_charge": False,
    },
    "NO-03": {
        "name": "Oslo",
        "standard": [("2005-01-01", "0.25")],
        "reduced": [("2005-01-01", "0.15")],
        "exempt": ("books",),
        "reverse_charge": False,
    },
    "SE-AB": {
        "name": "Stockholm",
        "standard": [("1990-07-01", "0.25")],
        "reduced": [("1990-07-01", "0.12")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "DK-84": {
        "name": "Hovedstaden",
        "standard": [("1992-01-01", "0.25")],
        "reduced": [("1992-01-01", "0.25")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "PL-MZ": {
        "name": "Mazowieckie",
        "standard": [("2011-01-01", "0.23")],
        "reduced": [("2011-01-01", "0.08")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "CZ-10": {
        "name": "Praha",
        "standard": [("2013-01-01", "0.21")],
        "reduced": [("2013-01-01", "0.12")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "AT-9": {
        "name": "Wien",
        "standard": [("2016-01-01", "0.20")],
        "reduced": [("2016-01-01", "0.10")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "HU-BU": {
        "name": "Budapest",
        "standard": [("2012-01-01", "0.27")],
        "reduced": [("2012-01-01", "0.05")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
    "GR-I": {
        "name": "Attiki",
        "standard": [("2016-06-01", "0.24")],
        "reduced": [("2016-06-01", "0.13")],
        "exempt": ("medicine",),
        "reverse_charge": True,
    },
}


class UnknownRegion(KeyError):
    pass


@dataclass(frozen=True)
class Rate:
    since: date
    value: Decimal


@dataclass(frozen=True)
class Region:
    code: str
    name: str
    standard: tuple
    reduced: tuple
    exempt: tuple
    reverse_charge: bool

    def standard_on(self, day: date) -> Decimal:
        return _rate_on(self.standard, day, self.code, "standard")

    def reduced_on(self, day: date) -> Decimal:
        return _rate_on(self.reduced, day, self.code, "reduced")


def _rate_on(history: tuple, day: date, code: str, kind: str) -> Decimal:
    current = None
    for r in history:
        if r.since <= day:
            current = r.value
    if current is None:
        raise ValueError(f"{code} has no {kind} rate on {day.isoformat()}")
    return current


def _history(rows) -> tuple:
    out = tuple(Rate(date.fromisoformat(d), Decimal(v)) for d, v in rows)
    for a, b in zip(out, out[1:]):
        if b.since <= a.since:
            raise ValueError("a rate history must be in date order")
    return out


_CACHE = {}


def region(code: str) -> Region:
    code = code.strip().upper()
    if code not in _CACHE:
        row = REGIONS.get(code)
        if row is None:
            raise UnknownRegion(code)
        _CACHE[code] = Region(
            code=code,
            name=row["name"],
            standard=_history(row["standard"]),
            reduced=_history(row["reduced"]),
            exempt=tuple(row["exempt"]),
            reverse_charge=row["reverse_charge"],
        )
    return _CACHE[code]


def regions() -> list:
    return [region(c) for c in sorted(REGIONS)]


def validate_table() -> list:
    """The problems of the table, for the finance team's import check. Empty when the table is sound."""
    problems = []
    for code, row in sorted(REGIONS.items()):
        for key in ("name", "standard", "reduced", "exempt", "reverse_charge"):
            if key not in row:
                problems.append(f"{code}: missing {key}")
        try:
            r = region(code)
        except (ValueError, KeyError) as e:
            problems.append(f"{code}: {e}")
            continue
        for rate in r.standard + r.reduced:
            if not Decimal("0") <= rate.value < Decimal("1"):
                problems.append(f"{code}: rate {rate.value} out of range")
        if r.reduced and r.standard and r.reduced[-1].value > r.standard[-1].value:
            problems.append(f"{code}: reduced rate above the standard rate")
        for cat in r.exempt:
            if not cat.islower():
                problems.append(f"{code}: category {cat!r} must be lower case")
    return problems


def reverse_charged(customer, seller_region: str) -> bool:
    """A B2B sale to a customer of another region that reverse charges, with a VAT id: the buyer pays the tax."""
    if not (customer.business and customer.vat_id):
        return False
    if customer.region.upper() == seller_region.upper():
        return False
    return region(customer.region).reverse_charge and region(seller_region).reverse_charge


def rate_for(category: str, customer, issued: date, seller_region: str) -> Decimal:
    """The tax rate of a line: 0 when reverse charged or exempt, else the reduced or the standard rate of the day."""
    if reverse_charged(customer, seller_region):
        return Decimal("0")
    r = region(customer.region)
    if category in r.exempt:
        return Decimal("0")
    if category in REDUCED_CATEGORIES and r.reduced:
        return r.reduced_on(issued)
    return r.standard_on(issued)


def describe_rate(rate: Decimal) -> str:
    """"14%", "5.5%", "14.975%" — the rate as the invoice prints it."""
    pct = (rate * 100).normalize()
    text = format(pct, "f")
    return f"{text}%"


def note_for(category: str, customer, seller_region: str) -> str:
    """The legal note an invoice line needs, if any."""
    if reverse_charged(customer, seller_region):
        return "Reverse charge: VAT due by the customer"
    if category in region(customer.region).exempt:
        return f"Exempt ({category})"
    return ""


def summarize(lines) -> list:
    """The tax summary of an invoice: one row per rate, (rate, net, tax), highest rate first."""
    rows = {}
    for line in lines:
        net, tax = rows.get(line.tax_rate, (Decimal("0.00"), Decimal("0.00")))
        rows[line.tax_rate] = (net + line.net, tax + line.tax)
    return [(rate, net, tax) for rate, (net, tax) in sorted(rows.items(), key=lambda kv: kv[0], reverse=True)]


def effective_rate(lines) -> Decimal:
    """Tax over net for a set of lines (0 when there is no net), for the margin reports."""
    net = sum((l.net for l in lines), Decimal("0"))
    tax = sum((l.tax for l in lines), Decimal("0"))
    if net == 0:
        return Decimal("0")
    return tax / net


def rate_changes(since: date, until: date) -> list:
    """Every rate change between two days, (day, region, kind, rate), for the finance calendar."""
    out = []
    for r in regions():
        for kind, history in (("standard", r.standard), ("reduced", r.reduced)):
            for rate in history:
                if since <= rate.since <= until:
                    out.append((rate.since, r.code, kind, rate.value))
    return sorted(out)


def tax_for_line(net: Decimal, rate: Decimal) -> Decimal:
    """The tax of one invoice line."""
    if rate == 0 or net == 0:
        return Decimal("0.00")
    return _to_cents(_apply_rate(net, rate))


def _apply_rate(net: Decimal, rate: Decimal) -> Decimal:
    return net * rate


def _to_cents(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
