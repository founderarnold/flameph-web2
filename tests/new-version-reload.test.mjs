// Owner, 23 Dec 2026: a phone with the site already open kept the old version after a fix went live.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("open pages load a newer live version: on wake-up, every 10 minutes and on page moves, never while typing", async () => {
  const c = await read("src/components/NewVersionReload.tsx");
  for (const s of ['fetch("/api/version", { cache: "no-store" })', '"visibilitychange"', '"pageshow"', "10 * 60_000", "window.location.reload()", "if (!typing()) reloadFor(v)", "flame-reloaded-for", "}, [path]);"])
    assert.ok(c.includes(s), s);
  assert.match(await read("next.config.ts"), /NEXT_PUBLIC_BUILD_SHA: process\.env\.VERCEL_GIT_COMMIT_SHA \|\| "dev"/);
  assert.match(await read("src/app/api/version/route.ts"), /sha: process\.env\.VERCEL_GIT_COMMIT_SHA \|\| "dev"[\s\S]*no-store/);
  assert.match(await read("src/app/layout.tsx"), /<NewVersionReload \/>/);
});
