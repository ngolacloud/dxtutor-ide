def format_money(value):
    return f"{value:,.2f}"


def monthly_report(ledger, account):
    rows = ledger.for_account(account).by_month()
    lines = [f"{account}"]
    for month, total in rows.items():
        lines.append(f"  {month}  {format_money(total):>12}")
    lines.append(f"  total    {format_money(ledger.for_account(account).total()):>12}")
    return "\n".join(lines)
