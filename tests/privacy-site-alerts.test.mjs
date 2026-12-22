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
  // Renamed when the FLAME POS daily summary joined these alerts (owner, 21 Dec 2026); the notice names the same label.
  assert.match(prefs, /label: "Alerts from NegosyoDepot and FLAME POS"/);
  assert.match(await read("src/app/legal/privacy/page.tsx"), /&ldquo;Alerts from NegosyoDepot and FLAME POS&rdquo;/);
});
