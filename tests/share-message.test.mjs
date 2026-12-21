// Owner request 21 Dec 2026: a shared FLAME PH post link says what it is (from FLAME PH, which kind of post, who posted it),
// so the person who gets it in a chat is not wary of opening it; investor posts carry the short warning and the reminder link.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p, deps = {}) => {
  let src = await read(p);
  for (const [spec, url] of Object.entries(deps)) src = src.replaceAll(`"${spec}"`, `"${url}"`);
  const url = toUrl(ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return { mod: await import(url), url };
};

const legal = await load("src/lib/legal-text.ts");
const industries = await load("src/lib/industries.ts");
const rules = await load("src/lib/feed-rules.ts", { "@/lib/industries": industries.url });
const S = (await load("src/lib/share-message.ts", { "@/lib/feed-rules": rules.url, "@/lib/legal-text": legal.url })).mod;
const L = legal.mod;

test("a shared post says it is from FLAME PH, its kind, who posted it and a short quote", () => {
  const m = S.postShareMessage({ kind: "offer", investor: false, author: "Juan's Bakery", body: "Fresh pandesal every morning, order by 9 pm for delivery the next day in Quezon City and nearby areas. https://x.example" });
  assert.equal(m.title, "FLAME PH post: Offer by Juan's Bakery");
  const lines = m.text.split("\n");
  assert.match(lines[0], /^📩 A post shared from FLAME PH \(www\.flameph\.org\)/);
  assert.equal(lines[1], "Type: Offer (a product, service or promo)");
  assert.equal(lines[2], "Posted by: Juan's Bakery");
  assert.match(lines[3], /^“Fresh pandesal every morning.*…”$/);
  assert.ok(lines[3].length <= 84);
  assert.doesNotMatch(m.text, /x\.example/);
  assert.match(lines.at(-1), /The link opens www\.flameph\.org\. FLAME PH members log in to read the post\./);
});

test("an investor or funder post: no quote, the short warning and the full reminder link", () => {
  const m = S.postShareMessage({ kind: "update", investor: true, author: "Mintels", body: "Guaranteed returns on beachfront lots" });
  assert.equal(m.title, "FLAME PH post: Investor or funder by Mintels");
  assert.match(m.text, /Type: Investor or funder/);
  assert.doesNotMatch(m.text, /Guaranteed returns/);
  assert.ok(m.text.includes(`⚠️ ${L.INVESTOR_SHORT_EN}`));
  assert.ok(m.text.includes("Full reminder: https://www.flameph.org/reminders/investor"));
});

test("the link carries only the kind; the preview is built from it, never from the post", () => {
  assert.equal(S.sharePath("abc", "investor"), "/posts/abc?k=investor");
  assert.equal(S.sharedKind("question"), "question");
  assert.equal(S.sharedKind("<script>"), "update");
  assert.equal(S.sharedKind(undefined), "update");
  assert.deepEqual(Object.keys(S.sharedPostPreview("request")), ["title", "description"]);
  assert.equal(S.sharedPostPreview("request").title, "Shared FLAME PH post: Looking for");
  assert.match(S.sharedPostPreview("investor").description, /investor or funder post.*does not check or endorse/);
});

test("signed-out visitors see a plain welcome, not the post and not a bare log-in form", async () => {
  const w = await read("src/components/feed/SharedPostWelcome.tsx");
  assert.match(w, /A FLAME PH member shared a post with you/);
  assert.match(w, /Log in to read the post/);
  assert.match(w, /never asks for your password, PIN or OTP/);
  assert.doesNotMatch(w, /supabase|getPost|body/);
});
