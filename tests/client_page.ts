import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { h } from "../src/web/client/dom.ts";
import { renderText } from "../src/web/client/views/markdown.ts";
import { fakeDocument, FakeNode, root, walk } from "./helpers_client.ts";

function inPage<T>(action: () => T): T {
  const globals = globalThis as { document?: unknown };
  globals.document = fakeDocument;
  try {
    return action();
  } finally {
    delete globals.document;
  }
}

const render = (text: string) => inPage(() => h("div", {}, renderText(text)) as unknown as FakeNode);

test("page: hostile Markdown gives neither code nor remote content", () => {
  const page = render([
    "<script>alert(1)</script> <img src=x onerror=alert(1)>", "",
    "[a](javascript:alert(1)) [b](data:text/html,x) ![c](https://evil.dev/p.png) [d](https://evil.dev/x)", "",
    "| <iframe src=x> |\n|---|\n| [e](//evil.dev) |", "", "```html\n<svg onload=x>\n```", "", "<style>*{}</style>",
  ].join("\n"));
  const nodes = page.all();
  const allowed = new Set(["div", "p", "span", "a", "table", "thead", "tbody", "tr", "th", "td", "pre", "code", "#text"]);
  assert.deepEqual([...new Set(nodes.map((node) => node.tag))].filter((tag) => !allowed.has(tag)), []);
  assert.deepEqual(nodes.filter((node) => node.tag === "a").map((node) => node.attributes),
    [{ href: "https://evil.dev/x", target: "_blank", rel: "noopener noreferrer" }]);
  for (const node of nodes) for (const name of Object.keys(node.attributes)) assert.ok(!/^(?:on|style|src)/.test(name), name);
  assert.match(page.textContent, /<script>alert\(1\)<\/script>/);
  assert.match(page.textContent, /d \(evil\.dev\)/);
  assert.match(page.textContent, /https:\/\/evil\.dev\/p\.png/);
});

test("page: a link that names another site shows where it leads", () => {
  assert.match(render("[https://github.com](https://evil.dev/)").textContent, /\(evil\.dev\)/);
  assert.doesNotMatch(render("<https://x.dev/a>").textContent, /\(x\.dev\)/);
  for (const address of ["https://github.com@evil.dev/login", "https://github.com:x@evil.dev/", "https://g\u0456thub.com/a"]) {
    const { host } = new URL(address);
    assert.ok(render(`<${address}>`).textContent.endsWith(` (${host})`), address);
  }
  assert.match(render("[xn--gthub-n4a.com](https://user@xn--gthub-n4a.com/)").textContent, /\(xn--gthub-n4a\.com\)/);
  assert.equal(render("[[a](https://a.dev)](https://b.dev)").all().filter((node) => node.tag === "a").length, 1);
});

test("page: a link inside a text changes neither the token nor the view", () => {
  for (const target of ["#token=AAAA", "#token=AAAA%FF", "#%74oken=AAAA", "#/settings", "#/item/x", "#a%", "#"]) {
    const link = render(`# token AAAA\n[x](${target})`).all().find((node) => node.tag === "a")!;
    assert.match(link.attributes["href"]!, /^#[^/=]*$/, target);
    let prevented = false;
    let focused = "";
    const heading = { dataset: { slug: "tokenaaaa" }, focus: () => (focused = "tokenaaaa"), scrollIntoView() {} };
    const currentTarget = { closest: () => ({ querySelectorAll: () => [heading] }) };
    link.listeners["click"]!({ preventDefault: () => (prevented = true), currentTarget });
    assert.ok(prevented, target);
    if (target === "#token=AAAA") assert.equal(focused, "tokenaaaa");
  }
});

test("page: a very long text is shown without formatting", () => {
  assert.equal(render("[".repeat(150_000)).children[0]!.children.length, 150_000);
  const page = render("*a* ".repeat(40_000));
  assert.deepEqual(page.children.map((node) => node.tag), ["p", "pre"]);
  assert.match(page.children[0]!.textContent, /without formatting/);
  assert.equal(page.children[1]!.textContent.length, 160_000);
});

test("page: tasks, headings and long input", () => {
  const nodes = render("# T\n- [x] done\n- [ ] open").all();
  assert.equal(nodes.find((node) => node.attributes["data-slug"])?.tag, "h3");
  assert.deepEqual(nodes.filter((node) => node.tag === "input").map((node) => ["checked" in node.attributes, node.attributes["aria-label"]]), [[true, "done"], [false, "open"]]);
  for (const part of ["[", "*a ", "**a", "> ", "- ", "`", "|"]) render(part.repeat(20_000));
});

test("page: the sources keep to the content security policy", () => {
  for (const path of walk("src/web/client")) {
    const text = readFileSync(path, "utf8");
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|setHTML|srcdoc|\beval\b|new Function|\.style\b|style:/, path);
    assert.doesNotMatch(text.replaceAll("http://www.w3.org/2000/svg", ""), /["'`(]https?:\/\//, path);
  }
  const html = readFileSync(`${root}/assets/web/index.html`, "utf8");
  assert.doesNotMatch(html, /<style|style=|\son\w+=|https?:|<script(?![^>]*\ssrc="\/)|<script[^>]*>[^<]/);
  assert.doesNotMatch(readFileSync(`${root}/assets/web/style.css`, "utf8"), /url\(|@import/);
  assert.ok(readFileSync(`${root}/assets/web/index.html`, "utf8").includes("/client/web/client/main.js"));
});
