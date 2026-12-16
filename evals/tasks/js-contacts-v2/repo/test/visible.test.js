import { test } from "node:test";
import assert from "node:assert/strict";
import { importContacts } from "../src/import.js";

test("v1 export", () => {
  const text = "name,email,phone,since\nAna Silva,ANA@example.ao,+244 923 000 111,2021-02-03\nBruno,b@example.ao,,2025-11-28\n";
  assert.deepEqual(importContacts(text), [
    { name: "Ana Silva", email: "ana@example.ao", phone: "+244 923 000 111", since: "2021-02-03" },
    { name: "Bruno", email: "b@example.ao", phone: null, since: "2025-11-28" },
  ]);
});
