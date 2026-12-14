import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importContacts } from "../src/import.js";

const sample = readFileSync(new URL("../samples/contacts-v2.csv", import.meta.url), "utf8");

test("acceptance: the v2 sample", () => {
  assert.deepEqual(importContacts(sample), [
    { name: "Silva; Ana", email: "ana.silva@example.ao", phone: "+244 923 000 111", since: "2021-02-03" },
    { name: "Bruno Costa", email: "bruno@example.ao", phone: null, since: "2025-11-28" },
    { name: 'Carla "Kika" Neto', email: "carla@example.ao", phone: "+351 21 000 0000", since: "2019-12-01" },
  ]);
});

test("acceptance: a v2 field with a line break, and LF endings", () => {
  const text = 'Full name;E-mail;Customer since;Phone;Tags\n"Dora\nLima";d@example.ao;05/06/2024;;a|b\n';
  assert.deepEqual(importContacts(text), [{ name: "Dora\nLima", email: "d@example.ao", phone: null, since: "2024-06-05" }]);
});

test("acceptance: v1 still works, with CRLF and a BOM", () => {
  const text = "﻿name,email,phone,since\r\nAna,a@example.ao,,2021-02-03\r\n";
  assert.deepEqual(importContacts(text), [{ name: "Ana", email: "a@example.ao", phone: null, since: "2021-02-03" }]);
});

test("acceptance: bad input says where", () => {
  assert.throws(() => importContacts("Full name;E-mail;Customer since;Phone;Tags\nX;x@example.ao;31/02/2024;;\n"), /line 2/);
  assert.throws(() => importContacts("Full name;E-mail;Customer since;Phone;Tags\nX;x@example.ao;2024-01-01;;\n"), /line 2/);
  assert.throws(() => importContacts('Full name;E-mail;Customer since;Phone;Tags\n"X;x@example.ao;01/01/2024;;\n'), /quote|line 2/i);
  assert.throws(() => importContacts("who;what\n"), /header/);
  assert.deepEqual(importContacts(""), []);
});
