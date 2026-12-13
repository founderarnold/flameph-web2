// Mobile Navigation Phase 2 (owner, 29 Nov 2026): the phone menu drawer, enhanced in place (same component, same menu list).
// The browser checks (320-430px, visitor and member) are in scripts/release/mobile-menu-check.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync("src/components/MobileMenu.tsx", "utf8");
const body = readFileSync("src/components/MobileMenuBody.tsx", "utf8");
const dialog = readFileSync("src/components/shell/useDialog.ts", "utf8");

test("fixed header: official logo, tagline and a Close button with a visible word, at least 48px", () => {
  assert.match(shell, /<Logo link=\{false\}/);
  assert.match(shell, /TAGLINES\.main/);
  assert.match(shell, /data-autofocus className="btn btn-outline h-12 min-w-12/);
  assert.match(shell, /<span aria-hidden>\{labels\.close\}<\/span>/);
  assert.match(shell, /data-menu-header className="flex shrink-0/, "the header does not scroll away");
});

test("safe-area spacing on every side", () => {
  assert.match(shell, /env\(safe-area-inset-top\)/);
  assert.match(shell, /env\(safe-area-inset-left\)/);
  assert.match(shell, /env\(safe-area-inset-right\)/);
  assert.match(body, /env\(safe-area-inset-bottom\)/);
  assert.match(body, /env\(safe-area-inset-left\)/);
  assert.match(body, /env\(safe-area-inset-right\)/);
});

test("the list scrolls on its own; sub-links indented; full-width 48px rows", () => {
  assert.match(body, /min-h-0 flex-1 overflow-y-auto overscroll-contain/);
  assert.match(body, /data-menu-sub className="mb-3 ml-3 border-l-2/);
  assert.match(body, /flex min-h-12 w-full items-center/);
});

test("current page: highlighted, announced, and its section starts open and is marked", () => {
  assert.match(body, /aria-current=\{on \? "page" : undefined\}/);
  assert.match(body, /\(you are here\)/);
  assert.match(body, /useState<string \| null>\(currentKey\)/);
  assert.match(body, /the page you are on is in this section/);
});

test("page behind: pinned, set aside for screen readers and keyboards, restored on close", () => {
  assert.match(dialog, /c\.inert = true/);
  assert.match(dialog, /c\.inert = false/);
  assert.match(dialog, /position: "fixed"/);
  assert.match(dialog, /window\.scrollTo\(\{ top: y, left: 0, behavior: "instant" \}\)/);
  // Order on close: wake the page first, then move focus back to the button that opened the menu.
  assert.ok(dialog.indexOf("c.inert = false") < dialog.indexOf("opener.current?.focus"));
});

test("keyboard: arrow keys, Home and End move between rows; typing in search is left alone", () => {
  assert.match(body, /onKeyDown=\{onArrowKeys\}/);
  assert.match(body, /\["ArrowDown", "ArrowUp", "Home", "End"\]/);
  assert.match(body, /target\.matches\("input, textarea"\)/);
});
