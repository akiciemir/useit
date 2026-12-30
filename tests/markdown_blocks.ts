import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMarkdown, plain, type Block, type Inline } from "../src/packages/markdown/index.ts";

function inline(text: string): Inline[] {
  const [block] = parseMarkdown(text);
  assert.equal(block?.type, "paragraph");
  return block.type === "paragraph" ? block.children : [];
}

const text = (value: string): Inline => ({ type: "text", text: value });

test("markdown: headings, rules and paragraphs", () => {
  assert.deepEqual(parseMarkdown("# One #\nbody\nmore\n\nTwo\n---\n***\n####### no"), [
    { type: "heading", level: 1, children: [text("One")] },
    { type: "paragraph", children: [text("body more")] },
    { type: "heading", level: 2, children: [text("Two")] },
    { type: "rule" },
    { type: "paragraph", children: [text("####### no")] },
  ]);
});

test("markdown: code keeps its text", () => {
  assert.deepEqual(parseMarkdown("```ts title\nconst a = `*x*`;\n\n  <b>\n```\nafter"), [
    { type: "code", lang: "ts", text: "const a = `*x*`;\n\n  <b>" },
    { type: "paragraph", children: [text("after")] },
  ]);
  assert.deepEqual(parseMarkdown("~~~\nopen"), [{ type: "code", lang: "", text: "open" }]);
});

test("markdown: nested, ordered and task lists", () => {
  const [first, second] = parseMarkdown("- [x] done\n- [ ] open\n  1. deep\n  2. deeper\n\n     text\n\n3) three") as [Block, Block];
  assert.equal(first.type, "list");
  if (first.type !== "list") return;
  assert.deepEqual(first.items.map((item) => item.checked), [true, false]);
  const deep = first.items[1]!.blocks[1]!;
  assert.ok(deep.type === "list" && deep.ordered && deep.items.length === 2 && deep.items[1]!.blocks.length === 2);
  assert.ok(second.type === "list" && second.start === 3);
});

test("markdown: quotes hold blocks", () => {
  const [quote] = parseMarkdown("> # A\n> - b\n\nc");
  assert.ok(quote?.type === "quote");
  assert.deepEqual(quote.blocks.map((block) => block.type), ["heading", "list"]);
});

test("markdown: tables with alignment and escaped pipes", () => {
  const [table] = parseMarkdown("| a | b |\n|:--|--:|\n| x \\| y | `z` | extra |\n| short |\n\nend");
  assert.ok(table?.type === "table");
  assert.deepEqual(table.align, ["left", "right"]);
  assert.deepEqual(table.rows, [[[text("x | y")], [{ type: "code", text: "z" }]], [[text("short")]]]);
});

test("markdown: inline marks", () => {
  assert.deepEqual(inline("**a *b* c** ~~d~~ snake_case_name `` `e` ``"), [
    { type: "strong", children: [text("a "), { type: "em", children: [text("b")] }, text(" c")] },
    text(" "), { type: "strike", children: [text("d")] }, text(" snake_case_name "), { type: "code", text: "`e`" },
  ]);
  assert.deepEqual(inline("***x***"), [{ type: "em", children: [{ type: "strong", children: [text("x")] }] }]);
  assert.deepEqual(inline("2 * 3 * 4 \\*n\\* &amp;"), [text("2 * 3 * 4 *n* &")]);
  assert.deepEqual(inline("a  \nb\\\nc"), [text("a"), { type: "break" }, text("b"), { type: "break" }, text("c")]);
});

test("markdown: links and images", () => {
  assert.deepEqual(inline("[a **b**](https://x.dev/a_(b) \"t\") ![pic](./p.png)"), [
    { type: "link", href: "https://x.dev/a_(b)", children: [text("a "), { type: "strong", children: [text("b")] }] },
    text(" "), { type: "image", alt: "pic", href: "./p.png" },
  ]);
  assert.deepEqual(inline("see https://x.dev/a. <https://y.dev>"), [
    text("see "), { type: "link", href: "https://x.dev/a", children: [text("https://x.dev/a")] },
    text(". "), { type: "link", href: "https://y.dev", children: [text("https://y.dev")] },
  ]);
  assert.equal(plain(inline("http:// https://")), "http:// https://");
  assert.ok(inline("http:// https://").every((node) => node.type === "text"));
  assert.equal(plain(inline("[a](b c) <script>x</script>")), "[a](b c) <script>x</script>");
});

test("markdown: a long run of addresses is read once", () => {
  for (const part of ["-http://a", "-https://a//", "-http://", "-http://:", "<http://a/"]) {
    const started = performance.now();
    parseMarkdown(`${part.repeat(900_000 / part.length)}//`);
    assert.ok(performance.now() - started < 4000, `${part} took ${performance.now() - started} ms`);
  }
});

test("markdown: hostile input stays linear and shallow", () => {
  const size = 60_000;
  const parts = ["[", "]", "`", "*", "|", "![", "[a](", "](", "*a ", "**a", "_a_", "*a*", "` ``", "> ", "- ", "\\", "<http", "~~a", "|-", "#", " ", "=",
    "[*", "*[", "[a](b", "\n- ", "\n> ", "\n|", "a|b\n-|-\n", "http://a.", ".http", "http:///", "x\n", "a  \n", "& ", "\t"];
  const depthOf = (value: unknown): number => {
    let deepest = 0;
    const queue: [unknown, number][] = [[value, 0]];
    for (let next = queue.pop(); next; next = queue.pop()) {
      deepest = Math.max(deepest, next[1]);
      if (next[0] && typeof next[0] === "object") for (const child of Object.values(next[0])) queue.push([child, next[1] + 1]);
    }
    return deepest;
  };
  for (const part of [...parts, "`".repeat(300) + "x", ...parts.map((each) => `${each}\n`)]) {
    const hostile = part.repeat(Math.ceil(size / part.length));
    for (const input of [hostile, `${hostile}x`, `a|b\n-|-\n${hostile}`, `**a ${hostile} b**`]) {
      const started = performance.now();
      const blocks = parseMarkdown(input);
      assert.ok(performance.now() - started < 1500, `${JSON.stringify(part.slice(0, 20))} took ${performance.now() - started} ms`);
      assert.ok(depthOf(blocks) < 400, `${JSON.stringify(part.slice(0, 20))} is too deep`);
    }
  }
});
