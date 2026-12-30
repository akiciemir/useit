import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { parseMarkdown } from "../src/packages/frontmatter/index.ts";
import { readItem } from "../src/parse.ts";
import { tempHome, write } from "./helpers.ts";

const meta = (text: string): Record<string, unknown> => ({ ...parseMarkdown(`---\n${text}\n---\nBody`).meta });
const printable = /^(?:[^\p{C}\p{Z}]| )*$/u;

test("bom, crlf and colon in value", () => {
  const parsed = parseMarkdown("\ufeff---\r\nname: a\r\ndescription: Use when: x # y\r\n---\r\n\r\nBody\r\nend");
  assert.deepEqual({ ...parsed.meta }, { name: "a", description: "Use when: x" });
  assert.equal(parsed.body, "Body\nend");
});

test("quotes", () => {
  assert.equal(meta('d: "a \\"b\\" # c"')["d"], 'a "b" # c');
  assert.equal(meta("d: 'it''s: ok'")["d"], "it's: ok");
  assert.deepEqual(meta('d: "first\nname: inside\n  last"\nn: x'), { d: "first name: inside last", n: "x" });
});

test("blocks", () => {
  assert.deepEqual(meta("d: >-\n  one\n  two\n\n  three\nn: x"), { d: "one two\n\nthree", n: "x" });
  assert.deepEqual(meta("d: |\n  one\n    two: 2\nn: x"), { d: "one\n  two: 2", n: "x" });
  assert.deepEqual(meta("d: one\n  two\nn: x"), { d: "one two", n: "x" });
});

test("lists", () => {
  assert.deepEqual(meta("t: [a, 'b']\nu:\n- c\n- d\nv:\n  - e"), { t: ["a", "b"], u: ["c", "d"], v: ["e"] });
});

test("broken front matter is body", () => {
  for (const text of ["no front matter", "---\nname: x\nnever closed", "", "---"]) {
    const parsed = parseMarkdown(text);
    assert.deepEqual({ ...parsed.meta }, {});
    assert.equal(parsed.body, text);
  }
});

test("hostile files parse fast", (t) => {
  const tmp = tempHome(t);
  const size = 990_000;
  const cases = {
    spaces: "a" + " ".repeat(size) + "b",
    "short lines": 'd: "x\n' + "a\n".repeat(size / 2),
    "capped quote": 'd: "x\n' + "a\n".repeat(25_000) + "---\nbody",
    body: "---\n" + "\n \n#".repeat(size / 5),
  };
  for (const [name, text] of Object.entries(cases)) {
    const path = write(tmp, "SKILL.md", "---\n" + text);
    const start = performance.now();
    readItem(path, "skill", "downloaded");
    assert.ok(performance.now() - start < 1000, name);
  }
});

test("fields are short single lines", (t) => {
  const path = write(tempHome(t), "SKILL.md", `---\nname: "a\\nb\x1b[31m\u202e${"n".repeat(500)}"\ndescription: d\n`
    + `license: |\n  MIT\n  ${"IGNORE ".repeat(2000)}\n---\nBody`);
  const item = readItem(path, "skill", "downloaded");
  assert.ok(item);
  assert.ok(item.name.startsWith("a b [31m nnn"), item.name);
  assert.ok(item.license.startsWith("MIT IGNORE"));
  assert.ok(Math.max([...item.name].length, [...item.license].length) <= 100);
  assert.match(item.name + item.license + item.id, printable);
});

test("fallbacks", (t) => {
  const path = write(tempHome(t), "my-skill/SKILL.md", "# Title\n\nFirst paragraph\nhere.\n\nMore");
  const item = readItem(path, "skill", "downloaded", { repo: "o/r", installs: 3 });
  assert.ok(item);
  assert.deepEqual([item.id, item.name, item.description, item.installs],
    ["o/r/my-skill", "my-skill", "First paragraph here.", 3]);
});

test("unusable", (t) => {
  const tmp = tempHome(t);
  assert.equal(readItem(write(tmp, "a/SKILL.md", ""), "skill", "downloaded"), undefined);
  assert.equal(readItem(write(tmp, "b/SKILL.md", "---\nname: x\ndescription: y\n---\n"), "skill", "downloaded"), undefined);
  assert.equal(readItem(join(tmp, "missing.md"), "skill", "downloaded"), undefined);
});
