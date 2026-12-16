def format_money(cents):
    sign = "-" if cents < 0 else ""
    whole, frac = divmod(abs(cents), 100)
    return f"{sign}{whole:,}.{frac:02d}"


def monthly_report(ledger, account):
    rows = ledger.for_account(account).by_month()
    lines = [f"{account}"]
    for month, total in rows.items():
        lines.append(f"  {month}  {format_money(total):>12}")
    lines.append(f"  total    {format_money(ledger.for_account(account).total()):>12}")
    return "\n".join(lines)
