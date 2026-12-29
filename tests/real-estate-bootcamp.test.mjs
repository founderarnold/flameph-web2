// Real Estate Bootcamp in FLAME PH Academy: every lesson has its video, picture and captions, the words follow the
// owner's rules, and finishing is saved like every other course.
import assert from "node:assert/strict";
import { access, readFile, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => readFile(at(p), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = (src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const json = await read("src/content/real-estate-bootcamp.json");
const data = JSON.parse(json);
const mapilesJson = await read("src/content/real-estate-bootcamp-mapiles.json"), quizJson = await read("src/content/real-estate-bootcamp-quiz.json");
const lib = js(await read("src/lib/real-estate-bootcamp.ts"))
  .replace('"@/content/real-estate-bootcamp.json"', `"${toUrl(`export default ${json}`)}"`)
  .replace('"@/content/real-estate-bootcamp-mapiles.json"', `"${toUrl(`export default ${mapilesJson}`)}"`)
  .replace('"@/content/real-estate-bootcamp-quiz.json"', `"${toUrl(`export default ${quizJson}`)}"`)
  .replace('"@/content/real-estate-bootcamp-times"', `"${toUrl(js(await read("src/content/real-estate-bootcamp-times.ts")))}"`);
const B = await import(toUrl(lib));

test("eight starter lessons, each with a video, a picture, two caption files and a length", async () => {
  assert.equal(B.STARTER.length, 8);
  for (const l of B.STARTER) {
    const s = l.slug;
    const f = `public${B.media(s)}`;
    const { size } = await stat(at(`${f}.mp4`));
    assert.ok(size > 200_000 && size < 8_000_000, `${s} ${size}`);
    await access(at(`${f}.webp`));
    assert.match(B.minutes(l), /^[1-9]\d* min$/);
    const beats = l.scenes.flatMap((x) => x.beats);
    for (const [lang, key] of [["en", "en"], ["fil", "tl"]]) {
      const vtt = await read(`${f}.${lang}.vtt`);
      assert.ok(vtt.startsWith("WEBVTT"));
      // The captions are made from the same words as the page, so a changed lesson needs a new video.
      const said = vtt.split("\n").filter((x) => x && x !== "WEBVTT" && !x.includes("-->")).join(" ");
      for (const b of beats) assert.ok(said.includes(b[key]), `${s} ${lang}: "${b[key]}" is not in the captions. Make the video again (scripts/bootcamp).`);
    }
  }
});

test("the six Mapiles Realty videos come after the starter lessons", async () => {
  assert.deepEqual(B.MAPILES.map((l) => l.youtube), ["U-BMMfmEx-A", "7AS4Kuvw_Nk", "muj053k6UCg", "fAV_VvmfAvU", "w6DJyhOge-I", "Zb2hvQEiBQo"]);
  assert.deepEqual(B.SLUGS.slice(8), B.MAPILES.map((l) => l.slug));
  assert.equal(new Set(B.SLUGS).size, 14);
  for (const l of B.MAPILES) { await access(at(`public${B.picture(l)}`)); assert.match(B.minutes(l), /^[1-9]\d* min$/); }
  assert.match(B.MAPILES[1].note, /not a promise/);
});

test("every lesson ends with at least five questions, and mixing the answers keeps the right one", () => {
  const quiz = JSON.parse(quizJson);
  assert.deepEqual(Object.keys(quiz), B.SLUGS);
  for (const s of B.SLUGS) {
    const qs = B.questions(s);
    assert.ok(qs.length >= 5, s);
    qs.forEach((q, i) => {
      assert.ok(q.en && q.tl && q.why, `${s} ${i}`);
      assert.equal(q.options.length, 3); assert.equal(new Set(q.options).size, 3);
      assert.equal(q.options[q.answer], quiz[s][i][2][0]);
    });
    assert.ok(new Set(qs.map((q) => q.answer)).size > 1, `${s}: the right answer is always in the same place`);
  }
});

test("the words follow the owner's rules: no pay amounts, no director, no promises", () => {
  const words = data.lessons.flatMap((l) => [l.title, l.about, ...l.scenes.flatMap((s) => [s.h, ...s.beats.flatMap((b) => [b.en, b.tl, b.b ?? "", b.b2 ?? ""])])]).join("\n") + JSON.stringify([B.MAPILES, JSON.parse(quizJson)]);
  assert.doesNotMatch(words, /director/i);
  assert.doesNotMatch(words, /₱|\bPHP\b|\bpesos?\b/i);
  assert.doesNotMatch(words, /PRC (license )?(no\.|number) ?\d/i);
  assert.equal((words.match(/\d+ ?%/g) ?? []).filter((x) => x !== "35%").length, 0, "35% is the Pag-IBIG payment guide");
  for (const want of [/Marketing Associate/, /Sales Manager/, /agreement you signed/, /affiliate marketing agreement/, /no pay is promised/, /never guaranteed/, /Dr\. Joliber Mapiles/]) assert.match(words, want);
});

test("the small tasks open pages that exist", async () => {
  for (const [, href] of B.LESSONS.flatMap((l) => l.todo)) await access(at(`src/app${href}/page.tsx`));
});

test("saved progress keeps only real lessons, in order", () => {
  assert.deepEqual(B.readProgress(null), []);
  assert.deepEqual(B.readProgress("not json"), []);
  assert.deepEqual(B.readProgress('{"a":1}'), []);
  assert.deepEqual(B.readProgress(JSON.stringify(["your-role", "x", "welcome", "welcome"])), ["welcome", "your-role"]);
  assert.equal(B.nextLesson(["welcome"]), "your-role");
  assert.equal(B.nextLesson(B.SLUGS), null);
});

test("finishing needs a sign-in and is saved once; both Academy pages show the section", async () => {
  const action = await read("src/app/academy/real-estate-bootcamp/actions.ts");
  assert.match(action, /requireUser\(BOOTCAMP_PATH\)/);
  assert.match(action, /user_id: user\.id, key: BOOTCAMP_KEY/);
  assert.ok(B.BOOTCAMP_KEY.length <= 60);
  assert.ok((await read("src/lib/academy.ts")).includes(`BUILT_IN = ["${B.BOOTCAMP_KEY}"]`), "the bootcamp counts in \"courses done\"");
  for (const p of ["src/app/academy/page.tsx", "src/app/(member)/m/academy/page.tsx"]) {
    const src = await read(p);
    assert.doesNotMatch(src, /Wala pang published/, "the bootcamp is already open");
    assert.match(src, /Real Estate for MSMEs/); assert.match(src, /<RealEstateTrack/);
  }
});

test("lessons, videos and course links are for signed-in members only", async () => {
  const lesson = await read("src/app/academy/real-estate-bootcamp/[lesson]/page.tsx");
  assert.match(lesson, /!user \? <div[^>]*data-lesson-locked><SignInFirst/);
  assert.ok(lesson.indexOf("<SignInFirst id") < lesson.indexOf("<LessonPlayer slug") && lesson.indexOf(": <>") < lesson.indexOf("<LessonPlayer slug"));
  assert.doesNotMatch(lesson, /generateStaticParams/, "a ready-made page would be the same for everyone");
  const mw = await read("src/middleware.ts");
  assert.match(mw, /"\/academy\/:path\*", "\/bootcamp\/:path\*"/);
  assert.match(mw, /!data\.user && \/\^\\\/bootcamp\\\/\.\+\\\.\(mp4\|vtt\)\$\/i/);
  const open = await read("src/app/academy/page.tsx");
  assert.match(open, /select: "id,title,stage"/); assert.doesNotMatch(open, /c\.url/);
});
