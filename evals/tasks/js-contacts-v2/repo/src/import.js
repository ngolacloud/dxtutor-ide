// Imports the CRM's contacts export (format v1, see docs/export-v1.md) into our contact objects:
// { name, email, phone, since } — `since` is an ISO date (YYYY-MM-DD), `phone` may be null.

const V1_HEADER = ["name", "email", "phone", "since"];

export function importContacts(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  if (header.join(",") !== V1_HEADER.join(",")) throw new Error(`unknown export header: ${lines[0]}`);
  return lines.slice(1).map((line, i) => {
    const cells = line.split(",").map((c) => c.trim());
    if (cells.length !== 4) throw new Error(`line ${i + 2}: expected 4 fields`);
    const [name, email, phone, since] = cells;
    return { name, email: email.toLowerCase(), phone: phone || null, since };
  });
}
