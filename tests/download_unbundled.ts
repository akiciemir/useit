// Skills the bundle once held and has dropped, in repos whose download was already finished.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setup as base, skill } from "./download_fixture.ts";
import { write } from "./helpers.ts";

const AAS = "sickn33/agentic-awesome-skills";

async function setup(t: TestContext) {
  const s = await base(t);
  /** Every name is one bundled skill of the repo, with the text the repo has too. */
  const bundle = (repo: string, ...names: string[]): void => {
    for (const name of names) write(s.app.root, `bundled/${name}.md`, skill(name, `Body ${name}.`));
    write(s.app.root, "bundled/index.json", JSON.stringify(names.map((name) => ({ id: `${repo}/${name}`, path: `${name}.md` }))));
  };
  const repo = (name: string, ...skills: string[]): void =>
    s.repo(name, Object.fromEntries(skills.map((x) => [`${x}/SKILL.md`, skill(x, `Body ${x}.`)])));
  const manifest = (name: string): string => join(s.downloads, name.replace("/", "__"), "_manifest.json");
  return { ...s, bundle, repo, manifest };
}

test("skills that left the bundle are fetched from a finished repo, once", async (t) => {
  const s = await setup(t);
  s.bundle("o/r", "a", "b");
  s.repo("o/r", "a", "b", "c");
  s.repo("o/copies", "b", "x");
  s.repo("o/done", "y");
  assert.equal((await s.runPlan(9, "o/r", "o/copies", "o/done")).installed, 3);
  s.forget();
  await s.runPlan(9, "o/r", "o/copies", "o/done");
  assert.deepEqual(s.asked(), [], "nothing changed in the bundle");
  s.bundle("o/r", "b");
  assert.equal((await s.runPlan(9, "o/copies", "o/done", "o/r")).installed, 4);
  assert.deepEqual(s.asked(), ["o/r"]);
  assert.deepEqual(s.ids(), ["o/copies/x", "o/done/y", "o/r/a", "o/r/c"]);
  s.forget();
  await s.runPlan(9, "o/r", "o/copies", "o/done");
  assert.deepEqual(s.asked(), []);
});

test("a manifest of an older version is outdated only for the repo that lost bundled skills", async (t) => {
  const s = await setup(t);
  s.bundle(AAS, "a", "b");
  s.repo(AAS, "a", "b", "c");
  s.repo("o/done", "y");
  await s.runPlan(9, AAS, "o/done");
  for (const name of [AAS, "o/done"]) {
    const { bundled, ...old } = JSON.parse(readFileSync(s.manifest(name), "utf8"));
    assert.ok(Array.isArray(bundled));
    writeFileSync(s.manifest(name), JSON.stringify(old));
  }
  s.bundle(AAS, "b");
  s.forget();
  // One above what is there: the whole repo comes, and no other repo is started.
  s.repo("o/new", "z");
  const result = await s.runPlan(3, "o/done", "o/new", AAS);
  assert.deepEqual([result.installed, result.stopped], [3, ""]);
  assert.deepEqual(s.asked(), [AAS]);
});

test("a repo that is looked at again never loses skills to the target", async (t) => {
  const s = await setup(t);
  s.bundle("o/r", "a", "b", "keep");
  s.repo("o/r", "a", "b", "c", "d");
  assert.equal((await s.runPlan(2, "o/r")).installed, 2);
  s.bundle("o/r", "keep");
  assert.equal((await s.runPlan(3, "o/r")).installed, 4);
  assert.deepEqual(s.ids(), ["o/r/a", "o/r/b", "o/r/c", "o/r/d"]);
});

test("a repo that cannot be looked at again keeps its files and its place in the count", async (t) => {
  const s = await setup(t);
  s.bundle("o/r", "a", "keep");
  s.repo("o/r", "a", "b", "c");
  s.repo("o/two", "x", "y", "z");
  await s.runPlan(2, "o/r");
  const mine = join(s.downloads, "o__r", "b", "notes.txt");
  writeFileSync(mine, "mine");
  s.bundle("o/r", "keep");
  const result = await s.runPlan(3, "o/r", "o/two");
  assert.ok("o/r" in result.failed);
  assert.equal(readFileSync(mine, "utf8"), "mine");
  assert.equal(result.installed, 3, "one more, not three");
});

test("an unreadable bundle does not start a new fetch", async (t) => {
  const s = await setup(t);
  s.bundle("o/r", "a");
  s.repo("o/r", "a", "b");
  await s.runPlan(9, "o/r");
  write(s.app.root, "bundled/index.json", "{");
  s.forget();
  await s.runPlan(9, "o/r");
  assert.deepEqual(s.asked(), []);
  assert.ok(existsSync(join(s.downloads, "o__r", "b", "SKILL.md")));
});
