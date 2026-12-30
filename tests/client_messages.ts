import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BLOCK, WARN } from "../src/safety/rules.ts";
import { setLang } from "../src/web/client/texts/index.ts";
import { skipName, translate } from "../src/web/client/texts/messages.ts";
import { root, walk } from "./helpers_client.ts";

// Sentences in these sources that never reach the page, or only pass on a text of the system.
const NOT_SHOWN = [
  /^\$\{url\}: \$\{cause/, /^(?:CREATE|SELECT|BEGIN)/, /^[ .]/, /^(?:100\(|x?\[|\$\{cause)/, /^references /, /^not found$/,
];

const read = (path: string): string => readFileSync(`${root}/${path}`, "utf8").replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, "");

/** Every literal of the source that reads like a sentence, with a number in place of each value. */
function sentences(path: string): string[] {
  return [...read(path).matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)]
    .map((match) => match[1] ?? match[2]!)
    .filter((text) => /[A-Za-z}] [A-Za-z!(]/.test(text) && !NOT_SHOWN.some((pattern) => pattern.test(text)))
    .map((text) => text.replaceAll("\\`", "`"));
}

/** The values as the sources fill them in: the reason of a repo and a rule of the scanner are texts themselves. */
function filled(text: string): string {
  return text.replace(/^\$\{[^}]*\}:\$\{[^}]*\}: /, "a.md:1: ").replaceAll("${basename(path)}", "a").replace("${repo}: ", "o/r: ")
    .replace("mentions a pattern that ${label}", `mentions a pattern that ${BLOCK[0]!.label}`)
    .replace("the last with: ${reason}", "the last with: empty repo")
    .replace(/\$\{[^}]*\}/g, "7");
}

test("client: every fixed text of the scanner and the download has a Turkish one", () => {
  setLang("tr");
  const paths = [
    "src/safety/index.ts", "src/safety/hidden.ts", "src/safety/match.ts", "src/web/catalog.ts", "src/web/downloads.ts",
    "src/web/download_worker.ts", ...walk("src/download").map((path) => path.slice(root.length + 1).replaceAll("\\", "/")),
  ];
  // The API answers these with a code, which the page has its own text for.
  const byCode = new Set(["src/web/catalog.ts", "src/web/downloads.ts"].flatMap((path) => (
    [...read(path).matchAll(/ApiError\([^;\n]*?"[\w-]+", ["`]([^"`]+)/g)].map((match) => match[1]!)
  )));
  const texts = [...BLOCK, ...WARN].map((rule) => rule.label)
    .concat(paths.filter((path) => !path.endsWith("rules.ts")).flatMap(sentences))
    .filter((text) => ![...byCode].some((start) => text.startsWith(start))).map(filled);
  assert.ok(texts.length > 45, `only ${texts.length} texts were found`);
  assert.deepEqual(texts.filter((text) => translate(text) === text), []);
});

test("client: every reason to skip a skill has a Turkish name", () => {
  setLang("tr");
  const names = [
    ...read("src/download/choose.ts").matchAll(/skipped\["([^"]+)"\]/g),
    ...read("src/download/shared.ts").matchAll(/return "([^"]+)"/g),
    ...read("src/download/scanner.ts").matchAll(/resolve\("([^"]+)"\)/g),
  ].map((match) => match[1]!).filter((name) => name !== "full").concat("blocked");
  assert.deepEqual(names.filter((name) => skipName(name) === name), []);
});

test("client: variable parts are kept, and unknown texts and English stay", () => {
  setLang("tr");
  assert.equal(translate("docs/a.md:12: is large, only the first 512 KB were scanned"), "docs/a.md:12: büyük bir dosya, yalnızca ilk 512 KB tarandı");
  assert.equal(translate("o/r: 5 skills"), "o/r: 5 skill");
  assert.match(translate("9 repos in a row failed, the last with: empty repo"), /^art arda 9 depo .*boş depo$/);
  assert.equal(translate("fatal: unable to access"), "fatal: unable to access");
  assert.equal(skipName("constructor"), "constructor");
  setLang("en");
  assert.equal(translate("empty repo"), "empty repo");
  assert.equal(skipName("copy"), "copy");
});
