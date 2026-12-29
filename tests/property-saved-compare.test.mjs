import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const load = async (path) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const S = await load("src/lib/property-saved.ts");

test("saving keeps real property numbers only, newest first, and a second tap takes one out", () => {
  assert.deepEqual(S.toggleCode(S.toggleCode([], "RE-0001"), "RE-0002"), ["RE-0002", "RE-0001"]);
  assert.deepEqual(S.toggleCode(["RE-0002", "RE-0001"], "RE-0002"), ["RE-0001"]);
  assert.equal(S.toggleCode(Array.from({ length: 40 }, (_, i) => `RE-${1000 + i}`), "RE-0001").length, S.SAVED_MAX);
  for (const bad of [null, "", "x", "{}", '["<b>"]', "[1]"]) assert.deepEqual(S.readSavedCodes(bad), [], String(bad));
});

test("a comparison link holds up to 3 different properties", () => {
  assert.deepEqual(S.compareCodes("re-0001,RE-0002,RE-0001,x,RE-0003,RE-0004"), ["RE-0001", "RE-0002", "RE-0003"]);
  assert.deepEqual(S.compareCodes(undefined), []);
  assert.equal(S.compareHref(["RE-0001", "RE-0002"]), "/real-estate-for-msmes/properties/compare?p=RE-0001,RE-0002");
});

test("a missing detail says so, and rows with the same answer are marked", () => {
  assert.deepEqual(S.compareRows([[["Price", "1"], ["Floor area", "48 sqm"]], [["Price", "1"], ["Electricity", "Own"]]]), [
    { label: "Price", values: ["1", "1"], same: true }, { label: "Floor area", values: ["48 sqm", "Not stated"], same: false }, { label: "Electricity", values: ["Not stated", "Own"], same: false }]);
});

test("the poster always prints the broker's license, and is not made for old or closed properties", async () => {
  const [poster, saved] = await Promise.all(["src/app/real-estate-for-msmes/properties/[code]/poster/route.ts", "src/components/real-estate/useSaved.ts"].map(read));
  assert.match(poster, /p\.status !== "live" \|\| needsCheck\(p\.checked_on\)/);
  assert.match(poster, /PRC license no\. \$\{esc\(partner\.prc_no\)\}/);
  assert.match(poster, /For affiliate marketing of Mapiles Realty/);
  assert.match(poster, /esc\(p\.title\)/);
  assert.doesNotMatch(saved, /fetch\(/, "the saved list never leaves the device");
});

test("a property goes to a FLAME PH story with its picture, license and link, and only the member can post it", async () => {
  const [sheet, page, picture, server, composer, links] = await Promise.all(["src/components/share/ShareSheet.tsx", "src/app/(member)/new-post/page.tsx", "src/app/real-estate-for-msmes/properties/[code]/story-picture/route.tsx", "src/lib/property-share-server.ts", "src/components/feed/Composer.tsx", "src/lib/real-estate-links.ts"].map(read));
  assert.match(sheet, /\{story && <Link/, "only pages that offer a story show the button");
  assert.match(page, /property: code, \.\.\.\(by \? \{ by \}/, "kept through sign-in");
  assert.match(page, /listing\?\.status === "live" && !needsCheck/);
  assert.match(picture, /PRC no\. \$\{partner\.prc_no\}/);
  assert.match(server, /captionNote\(partner, lang, sharer\)/);
  assert.doesNotMatch(composer, /requestSubmit|\.submit\(/);
  assert.ok(links.includes('"https://mapiles.ai/recruitment/recruitment-form/?ref=10000395"'));
});
