// Imports the CRM's contacts export into our contact objects: { name, email, phone, since } — `since` is an ISO date
// (YYYY-MM-DD), `phone` may be null. Format v1: docs/export-v1.md; v2: docs/export-v2.md.

const V1_HEADER = "name,email,phone,since";
const V2_HEADER = "full name;e-mail;customer since;phone;tags";

/** Splits delimited text into rows of cells, with "quoted" fields (doubled quotes, delimiters and line breaks inside).
 *  Each row carries the line it started on. */
function rows(text, sep) {
  const out = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (c === "\n") line++;
        cell += c;
      }
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.length > 1 || row[0].trim() !== "") out.push({ line: start, cells: row });
      row = [];
      cell = "";
      line++;
      start = line;
    } else cell += c;
  }
  if (quoted) throw new Error(`line ${start}: a quote is not closed`);
  row.push(cell);
  if (row.length > 1 || row[0].trim() !== "") out.push({ line: start, cells: row });
  return out;
}

function isoFromDmy(value, line) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) throw new Error(`line ${line}: date ${JSON.stringify(value)} is not DD/MM/YYYY`);
  const [, d, mo, y] = m;
  const date = new Date(Date.UTC(+y, +mo - 1, +d));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d)
    throw new Error(`line ${line}: date ${value} does not exist`);
  return `${y}-${mo}-${d}`;
}

export function importContacts(text) {
  const body = text.replace(/^﻿/, "");
  const first = body.split(/\r?\n/, 1)[0].trim().toLowerCase();
  if (first === "") return [];
  if (first === V1_HEADER) {
    return rows(body, ",").slice(1).map(({ line, cells }) => {
      if (cells.length !== 4) throw new Error(`line ${line}: expected 4 fields`);
      const [name, email, phone, since] = cells.map((c) => c.trim());
      return { name, email: email.toLowerCase(), phone: phone || null, since };
    });
  }
  if (first === V2_HEADER) {
    return rows(body, ";").slice(1).map(({ line, cells }) => {
      if (cells.length !== 5) throw new Error(`line ${line}: expected 5 fields`);
      const [name, email, since, phone] = cells.map((c) => c.trim());
      return { name, email: email.toLowerCase(), phone: phone || null, since: isoFromDmy(since, line) };
    });
  }
  throw new Error(`unknown export header: ${first}`);
}
