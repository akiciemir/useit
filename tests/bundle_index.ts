import assert from "node:assert/strict";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { classify } from "../src/bundle/licenses.ts";
import { AAS, githubFile, type AasEntry } from "../src/bundle/lock.ts";
import { aasTerms, folderTerms, sameOrigin, type Terms } from "../src/bundle/terms.ts";
import { fingerprint } from "../src/download/folder.ts";
import { parseMarkdown } from "../src/packages/frontmatter/index.ts";
import { readItem } from "../src/parse.ts";
import { scan } from "../src/safety/index.ts";
import type { Item } from "../src/types.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BUNDLE = join(ROOT, "bundled");
const ALLOWED = new Set(["MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "CC-BY-4.0"]);
const MAX_BYTES = 25_000_000;
const MAX_SOURCE_BYTES = 10_240;
const REQUIRED = ["id", "kind", "name", "description", "origin", "path"];
const DEFAULTS = { repo: "", license: "", risk: "safe", installs: 0 } as const;

interface Found { path: string; link: boolean }

// Links to folders are not entered; links to files count as files.
function walk(folder: string): Found[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return walk(path);
    const link = entry.isSymbolicLink();
    return entry.isFile() || (link && statSync(path, { throwIfNoEntry: false })?.isFile()) ? [{ path, link }] : [];
  });
}

const posix = (path: string): string => relative(BUNDLE, path).split(sep).join("/");
const readText = (name: string): string => readFileSync(join(ROOT, name), "utf8").replace(/\r\n?/g, "\n");

function loadIndex(): Item[] {
  const raw = JSON.parse(readText("bundled/index.json")) as Record<string, unknown>[];
  return raw.map((entry) => {
    for (const key of REQUIRED) assert.ok(key in entry, `index.json: missing ${key}`);
    for (const key of Object.keys(entry)) assert.ok(REQUIRED.includes(key) || key in DEFAULTS, `index.json: unknown ${key}`);
    return { ...DEFAULTS, ...entry } as Item;
  });
}

const items = loadIndex();
const files = walk(BUNDLE);

test("index matches files", () => {
  const indexed = new Set(items.map((i) => i.path));
  const top = new Set(files.map((f) => posix(f.path)).filter((p) => /^(skills\/[^/]+\/[^/]+\/SKILL\.md|agents\/[^/]+\/[^/]+\.md)$/.test(p)));
  assert.deepStrictEqual(indexed, top);
  const folders = new Set(items.filter((i) => i.kind === "skill").map((i) => i.path.slice(0, i.path.lastIndexOf("/"))));
  for (const file of files) {
    const path = posix(file.path);
    if (path.startsWith("skills/")) assert.ok(folders.has(path.split("/").slice(0, 3).join("/")), path);
  }
  for (const item of items) {
    const again = readItem(join(BUNDLE, item.path), item.kind, "bundled", { name: item.name });
    assert.equal(again?.description, item.description, item.id);
  }
});

test("hashes match files", () => {
  const hashes = JSON.parse(readText("bundled/hashes.json")) as Record<string, string>;
  assert.deepStrictEqual(hashes, Object.fromEntries(items.map((i) => [i.id, fingerprint(join(BUNDLE, i.path), i.kind)])));
});

test("ids and paths", () => {
  assert.equal(new Set(items.map((i) => i.id.toLowerCase())).size, items.length);
  assert.equal(new Set(items.map((i) => i.path.toLowerCase())).size, items.length);
  const root = realpathSync(BUNDLE);
  for (const item of items) {
    assert.ok([`${item.repo}/${item.name}`, `${item.repo}/${item.name}@agent`].includes(item.id), item.id);
    assert.equal(item.origin, "bundled");
    const inside = relative(root, realpathSync(join(BUNDLE, item.path)));
    assert.ok(inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside), item.path);
  }
  for (const file of files) {
    assert.equal(file.link, false, file.path);
    assert.ok([...posix(file.path)].length <= 180, file.path);
  }
});

test("licenses are allowed and credited", () => {
  const notices = readText("THIRD_PARTY_NOTICES.md");
  const credited = new Map<string, [string, string]>();
  let section: [string, string] | undefined;
  for (const line of notices.split("\n## License texts\n")[0]!.split("\n")) {
    const head = /^## (\S+): (\S+)$/u.exec(line);
    const entry = /^- `(\S+\/\S+\/\S+)`$/u.exec(line);
    if (head) section = [head[1]!, head[2]!];
    else if (entry) {
      assert.ok(section, line);
      credited.set(entry[1]!, section);
    }
  }
  assert.deepStrictEqual(credited, new Map(items.map((i) => [i.id, [i.repo, i.license]])));
  for (const license of new Set(items.map((i) => i.license))) {
    assert.ok(ALLOWED.has(license), license);
    assert.ok(notices.includes(`\n### ${license} text 1\n`), license);
  }
});

// The upstream files are not here, so the text in the notices stands for the license they had.
test("every item passes the license rule of the build", () => {
  const [credits, bodies] = readText("THIRD_PARTY_NOTICES.md").split("\n## License texts\n") as [string, string];
  const texts = new Map([...bodies.matchAll(/^### (.+)\n\n~~~~text\n([\s\S]*?)\n~~~~$/gm)].map((m) => [m[1]!, m[2]!]));
  const credited = new Map<string, string>();
  let text: string | undefined;
  for (const line of credits.split("\n")) {
    const label = /^- License: (.+ text \d+), from /.exec(line);
    const entry = /^- `(\S+)`$/.exec(line);
    if (label) text = texts.get(label[1]!);
    else if (entry) credited.set(entry[1]!, text ?? "");
  }
  const passes = (item: Item): boolean => {
    const body = credited.get(item.id) ?? "";
    if (classify(body) !== item.license) return false;
    if (item.kind === "agent") return true;
    const folder = dirname(join(BUNDLE, item.path));
    const inside = new Map(walk(folder).map(({ path }) => [relative(folder, path).split(sep).join("/"), readFileSync(path)]));
    const { meta } = parseMarkdown(inside.get("SKILL.md")!.toString("utf8"));
    const terms: Terms = [String(meta["license_source"] ?? ""), body, ""];
    if (item.repo === AAS) {
      // The collection repeats the license fields of its index in the front matter.
      const place = githubFile(terms[0]);
      if (!place || !aasTerms(meta as unknown as AasEntry, new Map([[place.join("/"), terms]])) || !sameOrigin(meta, terms)) return false;
    }
    try {
      return folderTerms(folder, inside, meta, { license: item.license, terms }).license === item.license;
    } catch {
      return false;
    }
  };
  assert.deepStrictEqual(items.filter((item) => !passes(item)).map((item) => item.id), []);
});

test("sources are pinned", () => {
  const lock = JSON.parse(readText("sources.lock.json")) as {
    sources: Record<string, string>;
    skills_sh: Record<string, { commit: string }>;
    exclude: Record<string, string>;
  };
  const commits = new Map(Object.entries(lock.sources));
  for (const [repo, value] of Object.entries(lock.skills_sh)) commits.set(repo, value.commit);
  for (const item of items) assert.match(commits.get(item.repo) ?? "", /^[0-9a-f]{40}$/, item.repo);
  for (const pattern of Object.keys(lock.exclude)) {
    // fnmatch: only * and ? are used, and * also crosses "/".
    assert.doesNotMatch(pattern, /\[/);
    const regex = new RegExp(`^${pattern.replace(/[.+^${}()|\\\]]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "su");
    assert.deepStrictEqual(items.map((i) => i.id).filter((id) => regex.test(id)), [], pattern);
  }
});

test("risk is current", () => {
  for (const item of items) {
    const path = join(BUNDLE, item.path);
    const { risk } = scan(item.kind === "skill" ? dirname(path) : path);
    assert.notEqual(risk, "blocked", item.id);
    assert.equal(risk, item.risk, item.id);
  }
});

test("size", () => {
  assert.ok(files.reduce((sum, f) => sum + statSync(f.path).size, 0) < MAX_BYTES);
});

test("no source file over 10 KB", () => {
  const sources = walk(join(ROOT, "src"));
  assert.ok(sources.length > 0);
  const large = sources.map((f) => [relative(ROOT, f.path), statSync(f.path).size] as const).filter(([, size]) => size > MAX_SOURCE_BYTES);
  assert.deepStrictEqual(large, []);
});
