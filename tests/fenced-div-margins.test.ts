/**
 * Tests for `fenced-div-margins`: every fenced div sits at one inset inside the body text. No browser is available to
 * the tests, so they resolve the stylesheet's rules for the classes the renderer writes; the look on screen is checked
 * by hand (MT-30).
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

const KINDS = ["theorem", "lemma", "corollary", "proposition", "conjecture", "definition", "example", "exercise", "hypothesis"];

const css = (file: string) => readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * The horizontal box properties a fenced div of `kind` gets from the document stylesheet: the declarations of every
 * rule that names one of its classes by itself, in source order (all such selectors are equally specific).
 */
function horizontalBox(kind: string) {
  const own = [".markdownBody :global(.theorem-env)", `.markdownBody :global(.theorem-${kind})`];
  const box: Record<string, string> = {};
  for (const [, selectors, body] of css("CustomMarkdown.module.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((s) => own.includes(s.trim()))) continue;
    for (const declaration of body.split(";")) {
      const [property, value] = declaration.split(":").map((p) => p?.trim());
      if (!value) continue;
      if (property === "margin") {
        const v = value.split(/\s+/);
        box["margin-right"] = v[1] ?? v[0];
        box["margin-left"] = v[3] ?? v[1] ?? v[0];
      } else if (["margin-left", "margin-right", "width", "min-width", "max-width"].includes(property)) {
        box[property] = value;
      }
    }
  }
  return box;
}

// Verifies REQ-362 (UC-65)
test("every kind of fenced div has the same left and right margin, whatever its content", () => {
  for (const kind of KINDS) {
    const box = horizontalBox(kind);
    assert.equal(box["margin-left"], "var(--float-margin)", `${kind}: left margin`);
    assert.equal(box["margin-right"], "var(--float-margin)", `${kind}: right margin`);
    // A width that follows the content, or a cap on it, would move the edges of a short one.
    assert.ok(box.width === undefined || box.width === "auto", `${kind}: width is ${box.width}`);
    assert.equal(box["max-width"], undefined, `${kind}: max-width`);
  }
});

// Verifies REQ-362 (UC-65)
test("the inset is 2.5ch", () => {
  const values = [...css("CustomMarkdown.module.css").matchAll(/--float-margin:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.deepEqual(values, ["2.5ch"]);
});

// Verifies REQ-362 (UC-65)
test("the slide stylesheet does not change the margins or the width of a fenced div", () => {
  for (const [, selectors, body] of css("slides/slides.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/theorem/.test(selectors)) continue;
    assert.doesNotMatch(body, /(^|;)\s*(margin(-left|-right)?|(min-|max-)?width)\s*:/, selectors.trim());
  }
});

// Verifies REQ-362 (UC-65)
test("the renderer gives every fenced div the classes the stylesheet rules name", () => {
  const { renderMarkdown, renderToStaticMarkup } = t.state.ssr;
  for (const kind of KINDS) {
    const html: string = renderToStaticMarkup(renderMarkdown(`:::${kind} Name\nShort.\n:::\n`, { id: null }));
    assert.match(html, new RegExp(`<div class="theorem-env theorem-${kind}"`), kind);
  }
});
