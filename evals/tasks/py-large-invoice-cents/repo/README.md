# billing

The shop back office's billing package: catalog, discounts, taxes by region, invoices and reports.

```sh
python3 -m unittest discover -s tests -q
```

- `billing/catalog/` — the product list (exported from the warehouse) and the lookup.
- `billing/pricing/` — discounts (line percentage, B2B volume tiers) and taxes by region with the rate history.
- `billing/invoice.py` — an invoice from the lines the sales team entered.
- `billing/formatting.py`, `billing/reports.py` — the invoice as text, and the back-office reports.
