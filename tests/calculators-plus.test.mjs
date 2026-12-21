// 0062: Calculators Plus. The database rules are tested on a local copy with supabase/tests/0062-database-tests.sql;
// this file checks the result cleaning, labels and formats, the comparison, and that the page, the actions and the
// shared result page follow the rules.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const C = await import(await js("src/lib/calculator-results.ts"));
const P = await import(await js("src/lib/ecosystem-points.ts"));
const sql = await read("supabase/migrations/0062_calculator_results.sql");
const strip = (s) => s.replace(/--.*$/gm, "");

test("a calculator's result message is cleaned: plain values only, lists left out", () => {
  const r = C.cleanResult({ type: "flame-calc-result", calculator: "break-even", lang: "en", inputs: { price: 99.456, "bad key": 1 },
    outputs: { unitsPerDay: 41.987, verdict: "ok", weeks: [{ end: 1 }], nope: Infinity } });
  assert.deepEqual(r, { calculator: "break-even", lang: "en", inputs: { price: 99.46 }, outputs: { unitsPerDay: 41.99, verdict: "ok" } });
  assert.equal(C.cleanResult({ calculator: "Bad Id!", outputs: { a: 1 } }), null);
  assert.equal(C.cleanResult({ calculator: "roi", outputs: {} }), null);
  assert.equal(C.cleanResult(null), null);
});

test("labels and formats read like a person wrote them", () => {
  assert.equal(C.labelFor("salesPerMonth"), "Sales per month");
  assert.equal(C.labelFor("ltvToCac"), "LTV to CAC");
  assert.equal(C.formatValue("salesPerMonth", 12500), "₱12,500");
  assert.equal(C.formatValue("roi", 23.45), "23.5%");
  assert.equal(C.formatValue("paybackMonths", 7.25), "7.3");
  assert.equal(C.formatValue("unitsPerDay", 42), "42");
  assert.equal(C.formatValue("ltvToCac", 3.2), "3.2");
  assert.equal(C.formatValue("costPerKm", 12), "₱12");
  assert.equal(C.formatValue("verdict", null), "—");
});

test("compare: every output of the chosen results, in order", () => {
  const rows = C.compareRows([{ outputs: { roi: 10, netGain: 500 } }, { outputs: { roi: 20, paybackMonths: 6 } }]);
  assert.deepEqual(rows.map((r) => r.key), ["roi", "netGain", "paybackMonths"]);
  assert.deepEqual(rows[2].values, ["—", "6"]);
  assert.equal(C.MAX_COMPARE, 3);
});

test("the unlock number is the same in the app, the points list and the database", () => {
  assert.equal(C.CALC_PLUS_MIN, 100);
  assert.equal(P.POINT_UNLOCKS.find((u) => u.key === "calculators_plus").min, 100);
  assert.match(strip(sql), /\(select p\.earned from public\.member_points\(auth\.uid\(\)\) p\), 0\) >= 100/);
  assert.match(strip(sql), /< 60\)/);
  assert.equal(C.MAX_SAVED, 60);
});

test("migration: additive, RLS, own rows only, sharing only through the owner's function", () => {
  const body = strip(sql);
  assert.doesNotMatch(body, /\bdrop table\b|\bdelete from\b|\btruncate\b/i);
  assert.match(body, /enable row level security/);
  assert.match(body, /revoke all on public\.calculator_results from anon, authenticated/);
  assert.doesNotMatch(body, /grant [^;]*update[^;]* on public\.calculator_results/i);
  assert.match(body, /shared = false/);
  assert.match(body, /where id = p_id and user_id = me/);
});

test("page, actions and shared page", async () => {
  const page = await read("src/app/business-calculators/page.tsx");
  const plus = await read("src/app/business-calculators/CalcPlus.tsx");
  const picker = await read("src/app/business-calculators/CalculatorPicker.tsx");
  const actions = await read("src/app/business-calculators/actions.ts");
  const shared = await read("src/app/calc/r/[id]/page.tsx");
  const server = await read("src/lib/calculator-results-server.ts");
  assert.match(picker, /flame-calc-result/);
  assert.match(picker, /e\.origin !== window\.location\.origin/);
  assert.match(page, /Calculators Plus/);
  assert.match(plus, /data-calc-plus="locked"/);
  assert.match(plus, /I-save sa account/);
  assert.match(plus, /data-calc-compare/);
  assert.match(actions, /eq\("user_id", m\.user\.id\)/);
  assert.match(actions, /share_calculator_result/);
  assert.match(server, /\.eq\("shared", true\)/);
  assert.doesNotMatch(server.replace(/\/\*\*[^]*?\*\//g, ""), /email|full_name|user_id/);
  assert.match(shared, /index: false/);
});
