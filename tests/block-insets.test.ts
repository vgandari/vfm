/**
 * Tests for `block-insets`: fenced divs, alerts, tables, code listings, algorithms, scores and display equations sit
 * 2.5ch inside both edges of the container they stand in, and a block nested in another is a further 2.5ch in.
 * No browser is available to the tests, so they resolve the stylesheet's rules for each block; the look on screen is
 * checked by hand (MT-31).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadApi } from "./helpers/loadApi.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const t = loadApi();
before(t.load);
after(t.cleanup);

const css = (file: string) => readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The selector the document stylesheet uses for each kind of block. */
const BLOCKS: Record<string, string> = {
  "fenced div": ".markdownBody :global(.theorem-env)",
  alert: ".markdownBody :global(.alert)",
  "code listing": ".markdownBody :global(.code-listing)",
  algorithm: ".markdownBody :global(.algorithm-block)",
  score: ".markdownBody :global(.music-block)",
  "display equation": ".markdownBody :global(.equation-wrapper)",
};
const TABLE = ".markdownBody table";

/** The horizontal box properties of the block, from every rule naming exactly that selector, in source order. */
function box(selector: string) {
  const out: Record<string, string> = {};
  for (const [, selectors, body] of css("CustomMarkdown.module.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((s) => s.trim() === selector)) continue;
    for (const declaration of body.split(";")) {
      const i = declaration.indexOf(":");
      if (i < 0) continue;
      const property = declaration.slice(0, i).trim();
      const value = declaration.slice(i + 1).trim().replace(/\s+/g, " ");
      if (property === "margin") {
        const v = value.split(/ (?![^(]*\))/);
        out["margin-right"] = v[1] ?? v[0];
        out["margin-left"] = v[3] ?? v[1] ?? v[0];
      } else if (["margin-left", "margin-right", "width", "min-width", "max-width"].includes(property)) {
        out[property] = value;
      }
    }
  }
  return out;
}

// Verifies REQ-362, REQ-370 (UC-67)
test("every block except a table has a left and right margin of 2.5ch and a width that follows its container", () => {
  for (const [name, selector] of Object.entries(BLOCKS)) {
    const b = box(selector);
    assert.equal(b["margin-left"], "var(--float-margin)", `${name}: left margin is ${b["margin-left"]}`);
    assert.equal(b["margin-right"], "var(--float-margin)", `${name}: right margin is ${b["margin-right"]}`);
    // A content-sized or capped width would move the edges of a short block, and a block inside another would not move in.
    assert.ok(b.width === undefined || b.width === "auto", `${name}: width is ${b.width}`);
    assert.equal(b["max-width"], undefined, `${name}: max-width is ${b["max-width"]}`);
  }
});

// Verifies REQ-362, REQ-370 (UC-67)
test("a table is never wider than its container less 2.5ch on each side", () => {
  const b = box(TABLE);
  assert.equal(b["max-width"], "calc(100% - 2 * var(--float-margin))");
  assert.equal(b["margin-left"], "auto");
  assert.equal(b["margin-right"], "auto");
});

// Verifies REQ-362 (UC-67)
test("the inset is 2.5ch, and it is the one value used", () => {
  const sheet = css("CustomMarkdown.module.css");
  assert.deepEqual([...sheet.matchAll(/--float-margin:\s*([^;]+);/g)].map((m) => m[1].trim()), ["2.5ch"]);
  assert.doesNotMatch(sheet, /calc\(\s*2\s*\*\s*var\(--float-margin\)\s*\)\s*;/, "no block is inset twice as far as another");
});

// Verifies REQ-371 (UC-67)
test("the column for equation numbers is inside the inset, on both sides, so the equation is centered with or without a number", () => {
  const sheet = css("CustomMarkdown.module.css");
  assert.match(sheet, /grid-template-columns:\s*var\(--eq-number-width\) 1fr var\(--eq-number-width\)/);
  assert.equal(box(BLOCKS["display equation"])["margin-left"], "var(--float-margin)");
});

// Verifies REQ-371 (UC-67)
test("an equation without a number still has the number columns, and one with a number has the same", () => {
  const { renderMarkdown, renderToStaticMarkup } = t.state.ssr;
  const render = (md: string, numberCaptions: "all" | "referenced") =>
    renderToStaticMarkup(renderMarkdown(`# T\n\n${md}\n`, { numberingDepth: 1, numberCaptions, id: null }));
  const md = "$$\na {#eq:a}\n$$";
  for (const html of [render(md, "all"), render(md, "referenced"), render("$$\nb\n$$", "all")]) {
    assert.match(html, /<div class="equation-row"/);
    assert.match(html, /class="equation-number-spacer"/);
    assert.match(html, /class="equation-block"/);
  }
});

// Verifies REQ-362 (UC-67)
test("the slide stylesheet does not change the side margins or width of a block", () => {
  for (const [, selectors, body] of css("slides/slides.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/theorem|alert|code-listing|algorithm-block|music-block|equation-wrapper/.test(selectors)) continue;
    assert.doesNotMatch(body, /(^|;)\s*(margin(-left|-right)?|(min-|max-)?width)\s*:/, selectors.trim());
  }
});
