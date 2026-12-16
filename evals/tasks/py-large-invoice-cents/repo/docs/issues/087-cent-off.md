# 087 — Invoices a cent off against the accounting ledger

Reported by: Finance (accounts receivable), 2026-03-09

Since the move to the new back office, the monthly reconciliation finds invoices whose tax (and therefore total) is
one cent BELOW what the accounting ledger computes. It is not every invoice: about one in forty, and always by one cent.

Examples from February:

| Invoice | Customer region | Line | Ours: tax | Ledger: tax |
|---|---|---|---|---|
| INV-2026-0311 | AO-LUA (food, 5%) | 1 x Coffee beans 1kg, 10% off: 11.70 net | 0.58 | 0.59 |
| INV-2026-0402 | ES-MD (21%) | 1 x USB-C cable 2m, 4.50 net | 0.94 | 0.95 |

The accounting rule (it is the law in every region we sell in, and our auditors check it):

- the tax of each line is computed on the line's net amount and rounded to the cent, half up: 0.005 becomes 0.01;
- the invoice's tax is the sum of the lines' rounded tax, and the total is net + tax.

Please fix the back office so it matches the ledger on every invoice. Do not change how the discounts are computed:
finance checked those and they match.
