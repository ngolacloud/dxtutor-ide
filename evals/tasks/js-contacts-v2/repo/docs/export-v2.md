# Contacts export, v2 (from CRM 2026.11)

The CRM's release notes, as sent to us:

> The export is now a "European" CSV: fields are separated by `;` and the file starts with a UTF-8 byte order mark.
> Columns were renamed and reordered: `Full name;E-mail;Customer since;Phone;Tags`.
> Fields that contain `;`, quotes or line breaks are quoted with `"`; a quote inside a quoted field is doubled.
> Dates are `DD/MM/YYYY`. Phones keep the country prefix as typed. `Tags` is a `|`-separated list (we may ignore it).
> Lines end with CRLF.

See samples/contacts-v2.csv for a real file (anonymised).
