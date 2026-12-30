import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "../src/sqlite.ts";
import { makeItem, write } from "./helpers.ts";
import { setup } from "./web_fixture.ts";

const ids = (json: { items: { id: string }[] }) => json.items.map(({ id }) => id);

test("web lists, filters and pages the catalog", async (t) => {
  const { ask, add, store, app } = await setup(t);
  add(...Array.from({ length: 60 }, (_, i) => makeItem(`lint${i}`, `lint number ${i} for code`, { installs: i })),
    makeItem("Alpha", "review", { installs: 5, origin: "bundled", kind: "agent", risk: "warn" }), makeItem("beta", "review", { installs: 5 }));
  const { syncCategories } = await app.load<typeof import("../src/categories/sync.ts")>("categories/sync.ts");
  const conn = store.connect();
  try {
    syncCategories(conn);
  } finally {
    conn.close();
  }
  const first = (await ask("/api/items")).json;
  assert.deepEqual([first.total, first.page, first.pageSize, first.items.length, first.items[0].id], [62, 1, 50, 50, "o/r/lint59"]);
  assert.deepEqual(Object.keys(first.items[0]).sort(), ["description", "id", "installs", "kind", "license", "name", "origin", "repo", "risk", "topics"]);
  assert.ok(first.items[0].topics.length > 0);
  const second = (await ask("/api/items?page=2")).json;
  assert.equal(new Set([...ids(first), ...ids(second)]).size, 62);
  assert.deepEqual(ids(second).slice(4, 8), ["o/r/Alpha", "o/r/beta", "o/r/lint5", "o/r/lint4"]);
  assert.deepEqual(ids((await ask("/api/items?page=9")).json), []);
  assert.deepEqual(ids((await ask("/api/items?kind=agent&origin=bundled&risk=warn&category=&q=")).json), ["o/r/Alpha"]);
  assert.deepEqual(ids((await ask("/api/items?q=review&origin=downloaded")).json), ["o/r/beta"]);
  assert.deepEqual(ids((await ask("/api/items?q=lint&risk=warn")).json), []);
  assert.equal((await ask("/api/items?q=%22*%28%27--%00%25&page=1")).status, 200);
  for (const query of ["page=0", "page=-1", "page=1.5", "page=x", "page=99999999", "kind=x", "origin=x"]) {
    assert.equal((await ask(`/api/items?${query}`)).json.error.code, "bad-request", query);
  }
  for (const category of ["nope", "*", "' OR 1=1 --"]) {
    assert.equal((await ask(`/api/items?category=${encodeURIComponent(category)}`)).json.error.code, "unknown-category");
  }

  const { groups } = (await ask("/api/categories")).json;
  assert.ok(groups.length > 5 && groups[0].topics[0].covers && groups[0].tr);
  assert.equal(groups.flatMap((group: any) => group.topics).filter((topic: any) => topic.count > 0).length > 0, true);
  const used = groups.find((group: any) => group.count > 0);
  assert.equal((await ask(`/api/items?category=${used.id}`)).json.total, used.count);
  const status = (await ask("/api/status")).json;
  assert.deepEqual([status.total, status.byKind, status.byRisk, status.downloadRunning, status.indexing, status.version],
    [62, { agent: 1, skill: 61 }, { safe: 61, warn: 1 }, false, false, "0.1.0"]);
});

test("web shows an item with its files", async (t) => {
  const { ask, skill, add, tmp } = await setup(t);
  skill("lint", "Line\u200B one.\n<b>x</b>", { repo: "o/r" });
  write(tmp, "items/lint/refs/a.md", "more");
  const { json } = await ask("/api/item?id=o/r/lint");
  assert.equal(json.text.trim(), "Line one.\n<b>x</b>");
  assert.deepEqual(json.files.map((file: any) => file.path), ["SKILL.md", "refs/a.md"]);
  assert.equal(json.files[1].bytes, 4);
  assert.deepEqual([json.source, json.changed, json.enabled], ["https://github.com/o/r", false, { target: join(tmp, "claude", "skills", "lint"), exists: false }]);
  assert.match(json.warnings.at(-1), /^1 invisible/);

  const path = write(tmp, "claude/agents/mine.md", "---\nname: mine\ndescription: mine\n---\nBody\n");
  add(makeItem("mine", "mine", { id: "installed/mine", origin: "installed", kind: "agent", repo: "", path }), makeItem("gone", "gone", { path: join(tmp, "none.md") }),
    makeItem("odd", "odd", { id: "o/r/a b&ü?#'\"%\u202E", path }));
  const own = (await ask("/api/item?id=installed/mine")).json;
  assert.deepEqual([own.text.trim(), own.source, own.enabled], ["Body", "", { target: path, exists: true }]);
  assert.deepEqual(own.files.map((file: any) => file.path), ["mine.md"]);
  assert.equal((await ask("/api/item?id=o/r/gone")).json.error.code, "missing");
  assert.equal((await ask(`/api/item?id=${encodeURIComponent("o/r/a b&ü?#'\"%\u202E")}`)).status, 200);
  for (const id of ["../../x", "%00", "%", "%ff", "o/r/lint%20", "O/R/LINT", "x".repeat(8000), "__proto__", "' OR 1=1 --"]) {
    assert.equal((await ask(`/api/item?id=${id.replaceAll(" ", "%20")}`)).json.error.code, "not-found", id);
  }
  assert.equal((await ask("/api/item")).json.error.code, "bad-request");
});

test("web enables an item once, and asks first after a warning", async (t) => {
  const { ask, skill, add, tmp } = await setup(t);
  const enable = (body: unknown) => ask("/api/enable", { method: "POST", body: JSON.stringify(body) });
  skill("lint");
  const target = join(tmp, "claude", "skills", "lint");
  const done = await enable({ id: "o/r/lint" });
  assert.deepEqual([done.status, done.json], [200, { target }]);
  assert.ok(existsSync(join(target, "SKILL.md")));
  assert.equal((await ask("/api/item?id=o/r/lint")).json.enabled.exists, true);
  writeFileSync(join(target, "SKILL.md"), "mine");
  const again = await enable({ id: "o/r/lint", confirm: true });
  assert.deepEqual([again.status, again.json.error.code], [409, "exists"]);
  assert.equal(readFileSync(join(target, "SKILL.md"), "utf8"), "mine");

  skill("tool");
  write(tmp, "items/tool/run.exe", "MZ");
  for (const confirm of [undefined, false, "true", 1]) {
    const refused = await enable({ id: "o/r/tool", confirm });
    assert.deepEqual([refused.status, refused.json.error.code, refused.json.warnings.length > 0], [409, "needs-confirmation", true]);
  }
  assert.ok(!existsSync(join(tmp, "claude", "skills", "tool")));
  assert.equal((await enable({ id: "o/r/tool", confirm: true })).status, 200);

  skill("later");
  write(tmp, "items/later/run.exe", "MZ");
  assert.equal((await ask("/api/item?id=o/r/later")).json.warnings.length, 1);
  write(tmp, "items/later/more.exe", "MZ");
  const changed = await enable({ id: "o/r/later", confirm: true });
  assert.deepEqual([changed.json.error.code, changed.json.warnings.length], ["needs-confirmation", 2], "a yes counts for the warnings that were shown");
  assert.equal((await enable({ id: "o/r/later", confirm: true })).status, 200);

  add(makeItem("here", "x", { origin: "installed" }));
  const refused = [["o/r/here", "installed"], ["o/r/none", "not-found"], ["../lint", "not-found"], ["", "bad-request"], [["o/r/lint"], "bad-request"]];
  for (const [id, code] of refused) assert.equal((await enable({ id })).json.error.code, code);
  const both = await Promise.all([skill("twice"), 0].map(() => enable({ id: "o/r/twice" })));
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
});

test("web changes the settings and keeps the rest of the file", async (t) => {
  const { ask, tmp } = await setup(t);
  const file = join(tmp, "home", "config.json");
  const put = (body: unknown) => ask("/api/config", { method: "PUT", body: JSON.stringify(body) });
  assert.deepEqual((await ask("/api/config")).json, { mode: "enforce", injection: "warn" });
  assert.deepEqual((await put({ mode: "suggest" })).json, { mode: "suggest", injection: "warn" });
  writeFileSync(file, '{"mine":{"a":[1]},"mode":"off"}');
  assert.deepEqual((await put({ injection: "off" })).json, { mode: "off", injection: "off" });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { mine: { a: [1] }, mode: "off", injection: "off" });
  for (const body of [{ mode: "x" }, { mode: null }, { other: 1 }, { mode: "off", __proto__x: 1 }, { mode: ["off"] }, JSON.parse('{"__proto__":{"mode":"off"}}')]) {
    assert.equal((await put(body)).json.error.code, "bad-request", JSON.stringify(body));
  }
  for (const damaged of ['{"mode": ', "[1]", "null"]) {
    writeFileSync(file, damaged);
    assert.equal((await put({ mode: "off" })).json.error.code, "config-failed");
    assert.equal(readFileSync(file, "utf8"), damaged);
  }
  assert.deepEqual(readdirSync(join(tmp, "home")).filter((name) => name.includes("config")), ["config.json"]);
});

test("web answers while the catalog is locked, replaced or gone", async (t) => {
  const { ask, skill, tmp, server } = await setup(t, { catalogMs: 700 });
  skill("lint");
  const path = join(tmp, "home", "catalog.db");
  const lock = new DatabaseSync(path);
  lock.exec("BEGIN IMMEDIATE");
  try {
    assert.equal((await ask("/api/items")).status, 200, "a writer does not stop readers");
  } finally {
    lock.close();
  }
  const damage = new DatabaseSync(path);
  damage.exec("PRAGMA wal_checkpoint(TRUNCATE); DROP TABLE items_fts; DROP TABLE item_topics");
  damage.close();
  for (const query of ["q=lint", "page=1"]) {
    const broken = await ask(`/api/items?${query}`);
    assert.deepEqual([broken.status, broken.json.error.code], [500, "internal"]);
    assert.doesNotMatch(broken.text, /useit-test|node_modules/);
  }
  assert.equal((await ask("/")).status, 200);
  mkdirSync(join(tmp, "claude"), { recursive: true });
  await server.close();
  await assert.rejects(ask("/"));
});

test("web says that the catalog is busy while another process rebuilds it", async (t) => {
  const { app, tmp } = await setup(t);
  const lock = new DatabaseSync(join(tmp, "home", "catalog.lock"));
  lock.exec("BEGIN EXCLUSIVE");
  const { start } = await app.load<typeof import("../src/web/server.ts")>("web/server.ts");
  const second = await start({ port: 0, catalogMs: 300 });
  const [base, token = ""] = second.url.split("/#token=");
  const get = (path: string) => fetch(base + path, { headers: { "X-Useit-Token": token } });
  try {
    const busy = await get("/api/items");
    assert.deepEqual([busy.status, ((await busy.json()) as any).error.code], [503, "catalog-busy"]);
    assert.equal((await get("/api/config")).status, 200);
  } finally {
    lock.close();
  }
  try {
    let status = 503;
    for (let i = 0; i < 100 && status === 503; i++) status = (await get("/api/items")).status;
    assert.equal(status, 200);
  } finally {
    await second.close();
  }
});
