// Writes src/content/nav.json (the computer header menus) from the shared menu list in src/lib/mobile-menu.ts
// (navigation Phase 2, owner GO 29 Nov 2026). Run after changing the menu list:  node scripts/build-nav.mjs
// tests/navigation-phase-2.test.mjs fails if nav.json and the menu list disagree.
import { readFile, writeFile } from "node:fs/promises";
import ts from "typescript";

const root = new URL("../", import.meta.url);
export async function desktopMenusFromCode() {
  const src = await readFile(new URL("src/lib/mobile-menu.ts", root), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const M = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  return M.desktopMenus();
}

/** The same layout as the hand-written file had: one group per line block, one link per line. */
export function formatNav(groups) {
  const item = (i) => "    " + JSON.stringify(i).replace(/":/g, "\": ").replace(/,"/g, ", \"").replace(/^\{/, "{ ").replace(/\}$/, " }");
  return "[\n" + groups.map((g) =>
    `  { "key": ${JSON.stringify(g.key)}, "label": ${JSON.stringify(g.label)}, "fil": ${JSON.stringify(g.fil)}, "items": [\n` +
    g.items.map(item).join(",\n") + "\n  ]}").join(",\n") + "\n]\n";
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const groups = await desktopMenusFromCode();
  await writeFile(new URL("src/content/nav.json", root), formatNav(groups));
  console.log(`nav.json: ${groups.map((g) => `${g.label} ${g.items.length}`).join(", ")}`);
}
