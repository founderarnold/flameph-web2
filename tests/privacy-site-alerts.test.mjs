import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

test("privacy notice explains NegosyoDepot alerts in plain words", async () => {
  const page = await read("src/app/legal/privacy/page.tsx");
  assert.match(page, /Alerts from NegosyoDepot/);
  assert.match(page, /The message itself stays on NegosyoDepot/);
  assert.match(page, /never the message/);
  assert.match(page, /href="\/account\/settings"/);
  assert.match(page, /blocked each other/);
});

test("the Settings label the notice names exists", async () => {
  const prefs = await read("src/lib/notification-prefs.ts");
  assert.match(prefs, /label: "Alerts from NegosyoDepot"/);
});
