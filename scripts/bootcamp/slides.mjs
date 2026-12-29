// Step 1 of 2: draws every slide of the Real Estate Bootcamp from src/content/real-estate-bootcamp.json.
// node scripts/bootcamp/slides.mjs <work folder>    (needs Playwright)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // also finds a Playwright installed with NODE_PATH
const root = path.resolve(import.meta.dirname, "../.."), out = path.resolve(process.argv[2]);
const data = JSON.parse(fs.readFileSync(`${root}/src/content/real-estate-bootcamp.json`, "utf8"));
const uri = (p, t) => `data:${t};base64,${fs.readFileSync(`${root}/public/${p}`).toString("base64")}`;
const font = (w) => `@font-face{font-family:J;font-weight:${w};src:url(${uri(`fonts/plus-jakarta-sans-latin-${w}-normal.woff`, "font/woff")})}`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** "need-property" is a whole picture; "hero:4:bl" is one quarter of hero-scenes-4. */
function art(img) {
  const [k, n, q] = img.split(":");
  if (k !== "hero") return `background-image:url(${uri(`real-estate/${img}.webp`, "image/webp")});background-size:cover;background-position:center`;
  return `background-image:url(${uri(`hero-scenes/hero-scenes-${n}.webp`, "image/webp")});background-size:204%;background-position:${q[1] === "l" ? "1%" : "99%"} ${q[0] === "t" ? "1%" : "99%"};aspect-ratio:1;`;
}
const css = [500, 700, 800].map(font).join("") + `
*{box-sizing:border-box;margin:0}body{width:1280px;height:720px;font-family:J;color:#14161c;background:#fff;overflow:hidden;position:relative}
.logo{position:absolute;right:56px;top:36px;height:40px}.crumb{position:absolute;left:64px;top:44px;font-size:21px;font-weight:700;color:#4b5262}
.body{position:absolute;left:64px;top:112px;width:700px}h1{font-size:52px;line-height:1.14;font-weight:800;color:#003289;letter-spacing:-.6px;text-wrap:balance}
ul{list-style:none;padding:0;margin-top:34px;display:grid;gap:22px}li{display:flex;gap:18px;align-items:flex-start;font-size:34px;line-height:1.25;font-weight:700}li.h{visibility:hidden}
li i{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;background:#0f7a3d;color:#fff;font-style:normal;font-size:24px;font-weight:800}.no li i{background:#c63d0c}li svg{width:20px;height:20px}
.no h1{color:#c63d0c}.now{color:#14161c}li.past{color:#4b5262}
.art{position:absolute;right:56px;top:112px;width:410px;height:410px;border-radius:28px}
.cover .art{left:0;top:0;width:560px;height:720px;border-radius:0}.cover .body{left:624px;top:168px;width:590px}.cover h1{font-size:56px}.cover .fil{font-size:29px;font-weight:500;margin-top:22px;color:#4b5262}
.n{display:inline-block;font-size:24px;font-weight:800;color:#c63d0c;margin-bottom:16px}
.bar{position:absolute;left:0;bottom:0;height:8px;background:#e8501a}.track{position:absolute;left:0;right:0;bottom:0;height:8px;background:#e8eefb}
.end{background:#003289;color:#fff}.end h1,.end .n{color:#fff}.end .body{top:190px;width:1080px}.end p{font-size:29px;line-height:1.45;margin-top:24px;font-weight:500;max-width:1000px}`;
const yes = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13l5 5L20 6"/></svg>';
const no = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logo = `<img class="logo" src="${uri("brand/flameph-logo-640.webp", "image/webp")}">`;
  const only = process.argv[3], bad = [];
  for (const [i, l] of data.lessons.entries()) {
    if (only && l.slug !== only) continue;
    const dir = `${out}/${l.slug}`; fs.mkdirSync(dir, { recursive: true });
    const total = l.scenes.reduce((n, s) => n + s.beats.length, 0) + 1; let k = 0;
    const shot = async (cls, html) => {
      await p.setContent(`<style>${css}</style><body class="${cls}">${html}<div class="track"></div><div class="bar" style="width:${(100 * Math.min(k + 1, total)) / total}%"></div></body>`);
      await p.evaluate(() => document.fonts.ready);
      // Text must stay above the captions and inside its column.
      const low = await p.evaluate(() => Math.max(...[...document.querySelectorAll(".body")].map((e) => e.getBoundingClientRect().bottom)));
      if (low > 640) bad.push(`${l.slug} ${k}: ${low}`);
      await p.screenshot({ path: `${dir}/${String(k++).padStart(2, "0")}.png` });
    };
    await shot("cover", `<div class="art" style="${art(l.image)};aspect-ratio:auto"></div>${logo}<div class="body"><span class="n">Real Estate Bootcamp · Lesson ${i + 1} of ${data.lessons.length}</span><h1>${esc(l.title)}</h1><p class="fil">${esc(l.fil)}</p></div>`);
    for (const s of l.scenes) {
      const items = s.beats.flatMap((x, j) => [x.b, x.b2].filter(Boolean).map((t) => ({ t, j })));
      for (let j = 0; j < s.beats.length; j++) {
        const lis = items.map((x) => `<li class="${x.j > j ? "h" : x.j < j ? "past" : "now"}"><i>${/^\d\. /.test(x.t) ? x.t[0] : s.no ? no : yes}</i><span>${esc(x.t.replace(/^\d\. /, ""))}</span></li>`).join("");
        await shot(s.no ? "no" : "", `<div class="crumb">Lesson ${i + 1}: ${esc(l.title.split(":")[0])}</div>${logo}<div class="body"><h1>${esc(s.h)}</h1><ul>${lis}</ul></div><div class="art" style="${art(s.img)}"></div>`);
      }
    }
    const next = data.lessons[i + 1];
    await shot("end", `<div class="body"><span class="n">${next ? `Next: Lesson ${i + 2}` : "Next: the Mapiles Realty videos"}</span><h1>${esc(next ? next.title : "Congratulations! You finished the starter lessons.")}</h1><p>First, answer the questions and do the small task below this video.</p><p style="font-size:22px;opacity:.85">General orientation for new partners. It is not legal, tax or loan advice. Rules were checked on ${data.checked} and can change.</p></div>`);
  }
  await b.close();
  if (bad.length) { console.error("Too long for the slide:\n" + bad.join("\n")); process.exit(1); }
})();
