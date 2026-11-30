// Member type tags on member cards and "Find members by type" on Find members (0043).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const transpile = (src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const regions = toUrl(transpile(await read("src/content/ph-regions.ts")));
const industries = toUrl(transpile(await read("src/lib/industries.ts")));
const D = await import(toUrl(transpile((await read("src/lib/directory-search.ts"))
  .replace('"@/content/ph-regions"', JSON.stringify(regions)).replace('"@/lib/industries"', JSON.stringify(industries)))));
const ALL = ["business", "aspiring_entrepreneur", "professional_expert", "manufacturer_supplier", "community_leader", "investor_funder"];

test("0043 only rebuilds two read-only functions, keeps every privacy rule, and has a rollback", async () => {
  const m = await read("supabase/migrations/0043_member_type_tags.sql");
  const code = m.replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /\b(drop table|delete from|truncate|drop column|alter table|create table|update public|insert into|create policy|drop policy)\b/i);
  assert.match(code, /followers int, member_type text\)/);
  assert.match(code, /p_types text\[\] default null\)/);
  assert.match(code, /p_types is null or cardinality\(p_types\) = 0 or c\.member_type = any \(p_types\)/);
  for (const keep of [/p\.status = 'active' and auth\.uid\(\) is not null and not public\.is_blocked_between\(p\.id, auth\.uid\(\)\)/,
    /not p\.hide_from_suggestions/, /not public\.is_blocked_between\(p\.id, me\.id\)/, /member_mutes/, /security definer set search_path = public/]) assert.match(code, keep);
  assert.match(code, /revoke all on function public\.member_cards_v2\(uuid\[\]\) from public, anon;/);
  assert.match(code, /revoke all on function public\.find_members\([^)]*text\[\]\) from public, anon;/);
  assert.match(code, /grant execute on function public\.find_members\([^)]*int, int, text\[\]\) to authenticated;/);
  const undo = await read("supabase/rollback/0043_member_type_tags_undo.sql");
  assert.match(undo, /drop function if exists public\.find_members\([^)]*int, int, text\[\]\);/);
  assert.doesNotMatch(undo.replace(/--.*$/gm, ""), /member_type/);
});

test("type filter reads one or more types from the address, drops unknown ones, and keeps them in the search address", () => {
  assert.deepEqual(D.readTypes(["community_leader", "manufacturer_supplier", "evil", "community_leader"], ALL), ["manufacturer_supplier", "community_leader"]);
  assert.deepEqual(D.readTypes("professional_expert,nope", ALL), ["professional_expert"]);
  assert.deepEqual(D.readTypes(undefined, ALL), []);
  const f = D.readFilters({ q: "Pampanga", type: ["manufacturer_supplier", "professional_expert"] }, [], ALL);
  assert.deepEqual(f.types, ["professional_expert", "manufacturer_supplier"]);
  assert.equal(D.filtersQuery(f), "?q=pampanga&type=professional_expert&type=manufacturer_supplier");
});

test("every profile type has a short tag; cards show it; Find members has the type filter and near-me picks", async () => {
  const inv = await read("src/lib/investor.ts");
  for (const t of ALL) assert.match(inv, new RegExp(`\\n  ${t}: \\{ tag: "[^"]{1,20}", plural: "[^"]+" \\}`), t);
  const card = await read("src/components/shell/MemberCard.tsx");
  assert.match(card, /isMemberType\(b\.member_type\)/);
  assert.match(card, /MEMBER_TYPE_TAGS\[type\]\.tag/);
  assert.match(card, /sr-only">Profile type: /);
  const page = await read("src/app/members/page.tsx");
  assert.match(page, /Find members by type/);
  assert.match(page, /name="type" value=\{t\}/);
  assert.match(page, /readFilters\(sp, chapters\.map\(\(c\) => c\.id\), TYPE_IDS\)/);
  assert.match(page, /"manufacturer_supplier", "professional_expert", "community_leader"/);
  const s = await read("src/lib/suggestions.ts");
  assert.match(s, /p_types: types/);
  assert.match(s, /if \(error && types\) \{ typesApplied = false;/, "before 0043 the page still works without the type filter");
  assert.match(s, /member_type: c\.member_type \?\? null/);
});

test("signed out on a filtered Find members link: sign in, then come back to the same filters", async () => {
  const page = await read("src/app/members/page.tsx");
  assert.match(page, /requireUser\(`\/members\$\{back0\.size \? `\?\$\{back0\}` : ""\}`\)/);
  assert.match(page, /back0\.append\(k, x\)/, "repeated ?type= values are all kept");
  const auth = await read("src/lib/auth.ts");
  assert.match(auth, /redirect\(`\/login\?next=\$\{encodeURIComponent\(next\)\}`\)/, "the whole address, with its filters, is passed to sign-in");
});
