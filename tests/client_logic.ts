import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { browseHash, NO_FILTERS, parseRoute } from "../src/web/client/route.ts";
import { en } from "../src/web/client/texts/en.ts";
import { bytes, errorText, number, preferredLang, setLang, t } from "../src/web/client/texts/index.ts";
import { tr } from "../src/web/client/texts/tr.ts";
import { slug, webAddress } from "../src/web/client/views/markdown.ts";
import { splitHits } from "../src/web/client/views/rows.ts";
import { root, walk } from "./helpers_client.ts";

test("client: an address leads back to the same view", () => {
  const filters = { q: "a&b #1 çalışma", category: "ai-agents/orchestration", kind: "skill", origin: "bundled", risk: "warn", page: 3 };
  assert.deepEqual(parseRoute(browseHash(filters, "o/r/50%?x")), { ...filters, view: "browse", id: "o/r/50%?x" });
  assert.equal(browseHash(NO_FILTERS), "#/");
  assert.equal(parseRoute("#/download").view, "download");
});

test("client: a damaged address falls back to the list", () => {
  for (const hash of ["", "#", "#/item/%E0%A4%A", "#token=x", "#/nowhere?page=-1&kind=x&risk=blocked&origin=__proto__", "#/?page=1e99"]) {
    assert.deepEqual(parseRoute(hash), { ...NO_FILTERS, view: "browse", id: "" }, hash);
  }
});

test("client: both languages have the same texts and placeholders", () => {
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  assert.deepEqual(Object.keys(tr), Object.keys(en));
  const source = walk("src/web/client").filter((path) => !path.includes("texts")).map((path) => readFileSync(path, "utf8")).join()
    + readFileSync(`${root}/src/web/client/texts/index.ts`, "utf8");
  const unused: string[] = [];
  for (const [key, text] of Object.entries(en)) {
    assert.deepEqual(holes(tr[key as keyof typeof tr]), holes(text), key);
    if (!source.includes(`"${key}"`)) unused.push(key);
  }
  assert.deepEqual(unused, []);
});

test("client: numbers, sizes and errors follow the language", () => {
  setLang("tr");
  assert.deepEqual([number(11_400), bytes(9_100), bytes(450_000_000), t("one")], ["11.400", "9,1 KB", "450 MB", "1 sonuç"]);
  setLang("en");
  assert.deepEqual([number(11_400), bytes(12), t("many", { n: "2" })], ["11,400", "12 B", "2 results"]);
  assert.equal(errorText("something-new"), en.errorInternal);
  assert.equal(preferredLang(["de-DE", "tr-TR", "en"]), "tr");
  assert.equal(preferredLang(["de"]), "en");
});

test("client: hits are split without changing the text", () => {
  const parts = splitHits("React (react) reacts", "react (.*");
  assert.deepEqual(parts.filter((part) => part.hit).map((part) => part.text), ["React", "react", "react"]);
  assert.equal(parts.map((part) => part.text).join(""), "React (react) reacts");
  assert.deepEqual(splitHits("a", ""), [{ text: "a", hit: false }]);
});

test("client: only web addresses become links", () => {
  for (const href of ["javascript:alert(1)", "JaVaScRiPt:x", "data:text/html,x", "file:///c:/x", "//evil.dev", "./a.md", "vbscript:x", " \u0001javascript:x"]) {
    assert.equal(webAddress(href), undefined, href);
  }
  assert.equal(webAddress("https://x.dev/a")?.host, "x.dev");
  assert.equal(slug("What's new? İki şey"), "whats-new-iki-şey");
});
