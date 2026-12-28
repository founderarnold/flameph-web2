// Phase 7 Step 15 piece 2: the admin "Test video service" check for the Cloudflare Realtime SFU settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VIDEO_ENV, VIDEO_TEST_TEXT, hasSessionId, looksLikeAppId, tidySetting, videoWhyFromStatus } from "../src/lib/call-video.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("setting names match what the owner added in Vercel", () => {
  assert.deepEqual(VIDEO_ENV, { appId: "CLOUDFLARE_REALTIME_APP_ID", secret: "CLOUDFLARE_REALTIME_APP_SECRET" });
});

test("pasted values are tidied and odd App IDs are refused", () => {
  assert.equal(tidySetting('  "Bearer abc123"  '), "abc123");
  assert.equal(tidySetting(undefined), "");
  assert.equal(looksLikeAppId("0123456789abcdef0123456789abcdef"), true);
  assert.equal(looksLikeAppId("../x?y"), false);
});

test("Cloudflare answers map to plain reasons", () => {
  assert.equal(videoWhyFromStatus(201), "ok");
  assert.equal(videoWhyFromStatus(401), "wrong_secret");
  assert.equal(videoWhyFromStatus(403), "wrong_secret");
  assert.equal(videoWhyFromStatus(404), "wrong_app_id");
  assert.equal(videoWhyFromStatus(500), "refused");
  assert.equal(hasSessionId({ sessionId: "s1" }), true);
  assert.equal(hasSessionId({}), false);
  for (const k of ["ok", "not_set", "wrong_secret", "wrong_app_id", "refused", "no_answer", "odd_answer", "admins_only"]) assert.ok(VIDEO_TEST_TEXT[k]);
});

test("the secret never leaves the server and the test is admins only", () => {
  const route = read("src/app/api/admin/video-service-test/route.ts");
  assert.match(route, /isAdminRole/);
  assert.doesNotMatch(route, /process\.env/);
  const server = read("src/lib/call-video-server.ts");
  assert.match(server, /import "server-only"/);
  assert.doesNotMatch(server, /console\.\w+\([^)]*secret/);
  assert.match(server, /NODE_ENV !== "production"/);
  const ui = read("src/components/admin/VideoServiceTest.tsx");
  assert.doesNotMatch(ui, /SECRET|process\.env/);
  assert.match(read("src/app/admin/chat-launch/page.tsx"), /<VideoServiceTest \/>/);
});

test("members never see end-to-end encrypted", () => {
  assert.doesNotMatch(read("src/components/admin/VideoServiceTest.tsx"), /end-to-end/i);
  for (const t of Object.values(VIDEO_TEST_TEXT)) assert.doesNotMatch(t, /end-to-end/i);
});
