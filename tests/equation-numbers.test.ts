/**
 * Tests for `equation-numbers`: which equations (and other labelled items) are numbered under each value of
 * `numberCaptions`, that a cross-reference inside a fenced div counts, and that no equation shows an empty "()".
 * Each test names the requirements (docs/REQUIREMENTS.md) and use cases (docs/USE_CASES.md) it verifies.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loadApi } from "./helpers/loadApi.ts";

const t = loadApi();
before(t.load);
after(t.cleanup);

type Mode = "all" | "referenced";
const render = (md: string, numberCaptions: Mode, extra: Record<string, unknown> = {}) =>
  t.state.ssr.renderToStaticMarkup(t.state.ssr.renderMarkdown(md, { numberingDepth: 1, numberCaptions, id: null, ...extra })).replace(/\sdata-line="\d+"/g, "");

/** What stands in each number column of the display math, in order ("" for a column that is empty). */
const numbers = (html: string) =>
  [...html.matchAll(/<span class="equation-number">(?:<span[^>]*><\/span>)?([^<]*)<\/span>/g)].map((m) => m[1]);
/** The text of every cross-reference link, and whether anything was shown as unresolved. */
const links = (html: string) => [...html.matchAll(/<a href="#[^"]*" class="xref">([^<]*)<\/a>/g)].map((m) => m[1]);
const unresolved = (html: string) => /style="color:red"|xref-unresolved/.test(html);
const emptyParens = (html: string) => /<span class="equation-number">(?:<span[^>]*><\/span>)?\(\)<\/span>/.test(html);

// Four labelled equations: a and b inside fenced divs, c and d in the body. Only a, via the lemma, and d are referenced.
const DOC = `# Title

:::definition Subspace {#def:a}
A definition.
$$
x = y {#eq:a}
$$
:::

:::lemma Step {#lem:b}
This uses [@def:a] and [@eq:a].
$$
p = q {#eq:b}
$$
:::

$$
a = b {#eq:c}
$$

$$
a = c {#eq:d}
$$

The body mentions [@eq:d].
`;

// Verifies REQ-367, REQ-019 (UC-66)
test("numberCaptions all: every labelled line of display math is numbered, and none is empty", () => {
  const html = render(DOC, "all");
  assert.deepEqual(numbers(html), ["(1.1a)", "(1.2a)", "(1.3a)", "(1.4a)"]);
  assert.ok(!emptyParens(html));
});

// Verifies REQ-367 (UC-66)
test("numberCaptions referenced: an equation that nothing refers to has no number, and no parentheses", () => {
  const html = render(DOC, "referenced");
  const spans = numbers(html);
  assert.ok(!emptyParens(html), `empty parentheses in ${JSON.stringify(spans)}`);
  assert.deepEqual(spans.filter((s) => s !== ""), ["(1.1a)", "(1.2a)"], "the two referenced equations, numbered without a gap");
  assert.equal(spans.length, 2, "an unreferenced line shows no number column text at all");
});

// Verifies REQ-368 (UC-66)
test("numberCaptions referenced: a reference inside a fenced div counts, and resolves", () => {
  const html = render(DOC, "referenced");
  assert.ok(!unresolved(html), "no reference is shown as unresolved");
  assert.ok(links(html).includes("Equation 1.1a"), "[@eq:a], written inside the lemma, links to the equation");
  assert.ok(links(html).includes("Definition 1.1"), "[@def:a], written inside the lemma, links to the definition");
  assert.match(html, /<p class="theorem-header"><strong>Definition 1\.1 — Subspace<\/strong>/);
  assert.match(html, /<p class="theorem-header"><strong>Lemma — Step<\/strong>/, "nothing refers to the lemma: it is not numbered");
});

// Verifies REQ-368 (UC-66)
test("numberCaptions referenced: a reference in a table caption, a footnote and a heading's text counts as before", () => {
  const md = "# T\n\n$$\na {#eq:a}\n$$\n\n$$\nb {#eq:b}\n$$\n\nCaption with [@eq:a]. {#tab:t}\n| x |\n|---|\n| 1 |\n\nNote.[^n]\n\n[^n]: See [@eq:b].\n";
  const html = render(md, "referenced");
  assert.deepEqual(numbers(html).filter((s) => s !== ""), ["(1.1a)", "(1.2a)"]);
});

// Verifies REQ-369 (UC-66)
test("numberCaptions referenced: an equation inside a fenced div that nothing refers to is numbered when it is referenced", () => {
  const md = "# T\n\n:::lemma Unreferenced {#lem:u}\nText.\n$$\ny {#eq:u}\n$$\n:::\n\nSee [@eq:u].\n";
  const html = render(md, "referenced");
  assert.deepEqual(numbers(html), ["(1.1a)"]);
  assert.deepEqual(links(html), ["Equation 1.1a"]);
  assert.match(html, /<strong>Lemma — Unreferenced<\/strong>/, "the lemma itself stays unnumbered");
});

// Verifies REQ-369 (UC-66)
test("numberCaptions referenced: a figure, a table and a listing inside a fenced div follow the same rule", () => {
  const md = [
    "# T",
    "",
    ":::example Things {#exm:e}",
    "![Figure caption](a.png) {#fig:a}",
    "",
    "![Other caption](b.png) {#fig:b}",
    "",
    "Table caption. {#tab:a}",
    "| x |",
    "|---|",
    "| 1 |",
    "",
    "```python Listing caption. {#lst:a}",
    "print(1)",
    "```",
    ":::",
    "",
    "See [@fig:a], [@tab:a] and [@lst:a].",
    "",
  ].join("\n");
  const html = render(md, "referenced");
  assert.ok(!unresolved(html));
  assert.deepEqual(links(html), ["Figure 1.1", "Table 1.1", "Listing 1.1"]);
  assert.doesNotMatch(html, /Figure 1\.2/, "the figure that nothing refers to has no number");
});

// Verifies REQ-367 (UC-66)
test("a block label is an anchor only, and shows neither a number nor parentheses in either mode", () => {
  const md = "# T\n\n$${#eq:whole}\nx\n$$\n\nSee [@eq:whole].\n";
  for (const mode of ["all", "referenced"] as const) {
    const html = render(md, mode);
    assert.ok(!emptyParens(html), mode);
    assert.match(html, /id="eq:whole"/, mode);
  }
});

// Verifies REQ-367 (UC-66)
test("several labelled lines in one block: only the referenced ones are numbered, and no column is empty parentheses", () => {
  const md = "# T\n\n$$\na {#eq:one}\nb {#eq:two}\nc {#eq:three}\n$$\n\nSee [@eq:three].\n";
  const html = render(md, "referenced");
  assert.ok(!emptyParens(html));
  assert.deepEqual(numbers(html).filter((s) => s !== ""), ["(1.1a)"]);
  assert.deepEqual(links(html), ["Equation 1.1a"]);
  assert.deepEqual(numbers(render(md, "all")), ["(1.1a)", "(1.1b)", "(1.1c)"]);
});

// Verifies REQ-367, REQ-368 (UC-66)
test("no document in this suite shows an empty pair of parentheses beside an equation, under either value of numberCaptions", () => {
  for (const mode of ["all", "referenced"] as const) {
    for (const md of [DOC, ":::theorem T\n$$\nq {#eq:q}\n$$\n:::\n", "$$\nz {#eq:z}\n$$\n"]) {
      assert.ok(!emptyParens(render(md, mode)), `${mode}: ${md.slice(0, 30)}`);
    }
  }
});
