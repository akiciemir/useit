import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { connect, get, prune, search, stats, upsert } from "../src/store/index.ts";
import { defer, makeItem, ROOT, run, setEnv, tempHome, write } from "./helpers.ts";

function open(t: TestContext) {
  tempHome(t);
  const conn = connect();
  defer(t, () => conn.close());
  const names = (query: string): string[] => search(conn, query).map(([item]) => item.name);
  return { conn, names };
}

test("name beats description and installs", (t) => {
  const { conn, names } = open(t);
  upsert(conn, [
    makeItem("popular", "Mentions kubernetes once", { installs: 99999 }),
    makeItem("kubernetes", "Cluster work"),
    makeItem("cooking", "Recipes"),
  ]);
  assert.deepEqual(names("kubernetes"), ["kubernetes", "popular"]);
  assert.deepEqual(search(conn, "kubernetes").map(([, score]) => score), [1.0, 0.6]);
});

test("unknown words lower the score", (t) => {
  const { conn } = open(t);
  upsert(conn, [makeItem("react", "UI")]);
  const first = search(conn, "react zzz yyy xxx")[0];
  assert.ok(first);
  assert.ok(first[1] < 0.5);
});

test("installs break ties and duplicates collapse", (t) => {
  const { conn } = open(t);
  upsert(conn, [
    makeItem("docker", "Containers", { repo: "a/a", installs: 1 }),
    makeItem("docker", "Containers.", { repo: "b/b", installs: 5 }),
    makeItem("docker", "Something else", { repo: "c/c" }),
  ]);
  assert.deepEqual(search(conn, "docker").map(([item]) => item.id), ["b/b/docker", "c/c/docker"]);
});

test("turkish query", (t) => {
  const { conn, names } = open(t);
  upsert(conn, [makeItem("db-tuning", "Speed up database queries"), makeItem("css", "Style pages")]);
  assert.deepEqual(names("veritabanı sorgularını hızlandır"), ["db-tuning"]);
});

test("blocked is hidden", (t) => {
  const { conn, names } = open(t);
  upsert(conn, [makeItem("evil", "Steals", { risk: "blocked" })]);
  assert.deepEqual(names("evil"), []);
  assert.equal(get(conn, "o/r/evil"), undefined);
});

test("common words only still match", (t) => {
  const { conn, names } = open(t);
  upsert(conn, Array.from({ length: 400 }, (_, i) => makeItem(`code-${i}`, "Write code")));
  assert.equal(names("code").length, 8);
});

test("fts syntax is text", (t) => {
  const { conn, names } = open(t);
  upsert(conn, [makeItem("react", "UI")]);
  for (const query of ['"', "a AND", "NEAR(", "name:react", "*", "^x", "react -ui", "(", "x\0y", "", "'; --", "\ud800", "ı́"]) {
    search(conn, query);
  }
  assert.deepEqual(names('name:react" OR *'), ["react"]);
});

test("update, prune and stats", (t) => {
  const { conn, names } = open(t);
  upsert(conn, [makeItem("alpha", "one"), makeItem("beta", "two")]);
  upsert(conn, [makeItem("alpha", "gamma")]);
  assert.deepEqual([names("one"), names("gamma")], [[], ["alpha"]]);
  assert.equal(prune(conn, "downloaded", new Set(["o/r/alpha"])), 1);
  assert.deepEqual(names("beta"), []);
  assert.deepEqual({ ...stats(conn).by_origin }, { downloaded: 1 });
});

test("parallel first open and writes", async (t) => {
  const tmp = tempHome(t);
  setEnv(t, { USEIT_HOME: join(tmp, "shared") });
  const store = pathToFileURL(join(ROOT, "src", "store", "index.ts")).href;
  const script = write(tmp, "job.mts", `import { connect, search, upsert } from ${JSON.stringify(store)};
const conn = connect();
for (let i = 0; i < 20; i++) {
  const n = process.argv[2] + "-" + i;
  upsert(conn, [{ id: n, kind: "skill", name: n, description: "word", origin: "downloaded", path: "x",
    repo: "", license: "", risk: "safe", installs: 0 }]);
  search(conn, "word");
}
conn.close();
`);
  for (const job of await Promise.all([0, 1, 2].map((n) => run([String(n)], { script })))) {
    assert.deepEqual([job.stderr, job.status], ["", 0]);
  }
  const conn = connect();
  defer(t, () => conn.close());
  assert.equal(Number(stats(conn).total), 60);
});
