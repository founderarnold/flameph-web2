// WeCare care circles (0089): connected by WeCare's server only, once, and a tapped Call rings once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanPairs } from "../src/lib/care-circle.ts";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", ref = `care-${"a".repeat(40)}`;

test("only two member codes and a pair code are taken from a call", () => {
  assert.deepEqual(cleanPairs([{ one: A, two: B, ref, note: "private" }]), [{ one: A, two: B, ref }]);
  for (const bad of [null, {}, [null], [{ one: A, two: A, ref }], [{ one: A, two: B, ref: "care-x" }], [{ one: "x", two: B, ref }]]) assert.deepEqual(cleanPairs(bad), []);
  assert.equal(cleanPairs(Array(50).fill({ one: A, two: B, ref })).length, 20);
});
test("only WeCare's signed server call can connect members or read numbers", () => {
  for (const [name, purpose] of [["care-connect", "care-connect"], ["care-unread", "care-unread"]]) {
    const api = read(`src/app/api/ecosystem/${name}/route.ts`);
    assert.match(api, new RegExp(`readSiteCall\\(admin, req, "${purpose}"\\)`)); assert.match(api, /call\.client !== "wecare"/); assert.match(api, /status: 401/);
  }
  const m = read("supabase/migrations/0089_wecare_care_circle.sql");
  for (const f of ["connect_care_pair(uuid, uuid, text, boolean)", "care_unread(uuid)"]) assert.ok(m.includes(`revoke all on function public.${f} from public, anon, authenticated`));
});
test("a call starts only after the database says that this member tapped Call in WeCare", () => {
  const c = read("src/components/messages/CareCallStart.tsx");
  assert.ok(c.indexOf('rpc("take_care_call"') < c.indexOf("dispatchEvent")); assert.match(c, /data === true/);
  assert.match(read("supabase/migrations/0089_wecare_care_circle.sql"), /call_by = auth\.uid\(\) and call_at > now\(\) - interval '2 minutes'/);
});
test("0089 deletes nothing and its undo keeps members' chats and friends", () => {
  assert.doesNotMatch(read("supabase/migrations/0089_wecare_care_circle.sql").replace(/--.*$/gm, "").replace(/on delete cascade/g, ""), /\bdrop\b|\bdelete\b|\btruncate\b/i);
  assert.doesNotMatch(read("supabase/rollback/0089_wecare_care_circle_undo.sql").replace(/--.*$/gm, ""), /delete from|friendships|drop table if exists public\.(?!care_links)/i);
});
