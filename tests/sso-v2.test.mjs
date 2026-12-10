import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("SSO v2 uses immutable subjects, single-use codes, replay records, and client secrets", () => {
  const migration = readFileSync("supabase/migrations/0016_sso_v2.sql", "utf8");
  const sso = readFileSync("src/lib/sso.ts", "utf8");
  const authorize = readFileSync("src/app/sso/authorize/route.ts", "utf8");
  assert.match(migration, /subject uuid not null unique/);
  assert.match(migration, /code_hash text not null unique/);
  assert.match(migration, /for update/i);
  assert.match(migration, /consumed_at is not null/);
  assert.match(migration, /revoke all on public\.ecosystem_sso_codes/);
  assert.match(sso, /SSO_SECRET_MARKETPLACEPH/);
  assert.match(sso, /SSO_SECRET_NEGOSYODEPOT/);
  assert.match(sso, /ecosystem_sso_replay/);
  assert.match(authorize, /createAuthorizationCode/);
  assert.match(authorize, /Invalid browser binding/);
});
