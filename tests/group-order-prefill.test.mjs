// "Start a group order" can be filled in from the address (for example from a NegosyoDepot supplier profile).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p, map = {}) => {
  let src = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(map)) src = src.replaceAll(`"${from}"`, `"${to}"`);
  return toUrl(src);
};
const industries = await js("src/lib/industries.ts");
const records = await js("src/lib/records.ts", { "@/lib/industries": industries });
const G = await import(await js("src/lib/group-order.ts", { "@/lib/records": records }));
const E = await import(await js("src/lib/ecosystem.ts"));

test("a NegosyoDepot link fills in the product, unit, price, minimum and the member's own quantity", () => {
  const p = G.groupOrderPrefill({ title: "Dried mango", unit: "packs", price: "45.5", min_quantity: "100", quantity: "25", from: "negosyodepot" });
  assert.deepEqual(p, { title: "Dried mango", unit: "packs", price: "45.5", minQuantity: "100", quantity: "25", from: "negosyodepot" });
  assert.equal(G.prefillQuery(p), "title=Dried+mango&unit=packs&price=45.5&min_quantity=100&quantity=25&from=negosyodepot");
});

test("anything outside the form's limits is left empty, and markup never comes through", () => {
  const p = G.groupOrderPrefill({ title: `<script>x</script>${"a".repeat(300)}`, unit: ["pcs", "kg"], price: "-1", min_quantity: "0", quantity: "20000", from: "evil" });
  assert.ok(!/[<>]/.test(p.title) && p.title.length <= G.GO_TITLE_MAX);
  assert.deepEqual([p.unit, p.price, p.minQuantity, p.quantity, p.from], ["", "", "", "", null]);
  assert.equal(G.groupOrderPrefill({ price: "1e5" }).price, "");
  assert.equal(G.groupOrderPrefill({ quantity: "10000" }).quantity, "10000");
  assert.equal(G.prefillQuery(G.groupOrderPrefill({})), "");
});

test("the page uses the pre-fill and keeps it through sign-in", async () => {
  const page = await read("src/app/(member)/group-order/new/page.tsx");
  for (const v of ["defaultValue={pre.title}", "defaultValue={pre.unit}", "defaultValue={pre.price}", "defaultValue={pre.minQuantity}", "defaultValue={pre.quantity || 1}"]) assert.ok(page.includes(v), v);
  assert.match(page, /requireUser\(`\/group-order\/new\$\{back \? `\?\$\{back\}` : ""\}`\)/);
  assert.match(page, /Each member pays the supplier directly/);
});

test("NegosyoDepot's Find suppliers page is a listed /go target", () => {
  assert.equal(E.ecoTarget("negosyodepot", "/#/suppliers"), "https://www.negosyodepot.com/#/suppliers");
  assert.equal(E.ecoTarget("negosyodepot", "/#/suppliers/../x"), null);
});
