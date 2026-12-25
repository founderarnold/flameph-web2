// More profile types (0042). Additive: the investor rules from 0026 stay exactly the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async (f) => (await readFile(new URL(`../${f}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

test("0042 only widens the allowed profile types and keeps every existing one", async () => {
  const sql = await read("supabase/migrations/0042_more_member_types.sql");
  const body = sql.split("\n").filter((l) => !l.startsWith("--")).join("\n");
  assert.match(body, /drop constraint if exists profiles_member_type/);
  for (const t of ["business", "aspiring_entrepreneur", "professional_expert", "manufacturer_supplier", "community_leader", "investor_funder"]) assert.match(body, new RegExp(`'${t}'`));
  assert.doesNotMatch(body, /\b(update|delete|insert|create|grant|policy|trigger|function)\b/i);
  const undo = await read("supabase/rollback/0042_more_member_types_undo.sql");
  assert.match(undo, /set member_type = 'business'/);
  assert.doesNotMatch(undo, /'investor_funder'\s*\)\s*;?\s*\n?\s*update|where member_type in \([^)]*investor_funder/);
});

test("every profile type has a label, help and a where-to-start guide with real links", async () => {
  const types = await read("src/lib/investor.ts");
  const keys = [...types.matchAll(/^  (\w+): \{ label: "([^"]+)", help: "([^"]+)" \}/gm)].map((m) => m[1]);
  assert.deepEqual(keys, ["business", "aspiring_entrepreneur", "professional_expert", "manufacturer_supplier", "community_leader", "investor_funder"]);
  const guides = await read("src/lib/member-type-guides.ts");
  for (const k of keys) assert.match(guides, new RegExp(`\\n  ${k}: \\{\\n    title:`), k);
  for (const [, href] of guides.matchAll(/href: "(\/[^"#]*)/g)) {
    const page = href === "/" ? "src/app/page.tsx" : `src/app${href}/page.tsx`;
    const alt = `src/app/(member)${href}/page.tsx`;
    const ok = await read(page).then(() => true, () => read(alt).then(() => true, () => false));
    assert.ok(ok, `missing page for ${href}`);
  }
});

test("the investor warning still shows before an investor or funder saves, on profile and in welcome", async () => {
  const picker = await read("src/components/profile/ProfileTypePicker.tsx");
  assert.match(picker, /t === "investor_funder" && \(/);
  assert.match(picker, /<InvestorWarning compact open \/>/); // full text showing before they choose (21 Dec 2026)
  assert.match(await read("src/app/account/profile/page.tsx"), /<ProfileTypePicker value=\{memberType\} \/>/);
  assert.match(await read("src/app/(member)/welcome/page.tsx"), /<ProfileTypePicker /);
  // Community leader is a self-description, never a FLAME PH role.
  assert.match(await read("src/lib/member-type-guides.ts"), /It is not a FLAME PH chapter role or title/);
});
