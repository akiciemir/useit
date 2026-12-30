import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { appCopy, defer, makeItem, run, tempHome, write, writeSkill } from "./helpers.ts";

type Store = typeof import("../src/store/index.ts");

// The app copy has no bundled/ folder, so recovery refills from tmp alone.
async function setup(t: TestContext) {
  const tmp = tempHome(t);
  const app = appCopy(tmp);
  const store = await app.load<Store>("store/index.ts");
  const conn = store.connect();
  let open = true;
  const close = (): void => {
    if (open) conn.close();
    open = false;
  };
  defer(t, close);
  writeSkill(tmp, "claude/skills/one/SKILL.md", "one");
  const db = join(tmp, "home", "catalog.db");
  const path = writeSkill(tmp, "home/skills/o__r/two/SKILL.md", "two");
  const item = makeItem("two", "Does things", { path: relative(join(tmp, "home", "skills"), path).replaceAll("\\", "/") });
  write(tmp, "home/skills/o__r/_manifest.json",
    JSON.stringify({ repo: "o/r", complete: true, items: [item], hashes: [], files: {} }));
  const recovered = (): void => {
    const again = store.connect();
    defer(t, () => again.close());
    const ids = again.prepare("SELECT id FROM items").all().map((row) => row["id"]);
    assert.deepEqual(new Set(ids), new Set(["installed/one", "o/r/two"]));
    assert.ok(existsSync(db + ".corrupt"));
  };
  return { tmp, app, store, conn, close, db, recovered };
}

const garbage = "not a database ".repeat(1000);

test("garbage file is replaced and refilled", async (t) => {
  const { close, db, recovered } = await setup(t);
  close();
  writeFileSync(db, garbage);
  writeFileSync(db + "-wal", "junk");
  recovered();
});

test("damaged pages are found", async (t) => {
  const { store, conn, close, db, recovered } = await setup(t);
  store.upsert(conn, Array.from({ length: 500 }, (_, i) => makeItem(`n${i}`, `word${i} `.repeat(50))));
  close();
  const data = readFileSync(db);
  data.fill(0xff, Math.floor(data.length / 2));
  writeFileSync(db, data);
  recovered();
});

test("locked database is not replaced", async (t) => {
  const { store, conn, db } = await setup(t);
  store.upsert(conn, [makeItem("keep", "me")]);
  const locked = (): never => {
    throw Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 5, errstr: "database is locked" });
  };
  const exec = t.mock.method(DatabaseSync.prototype, "exec", locked);
  const prepare = t.mock.method(DatabaseSync.prototype, "prepare", locked);
  try {
    assert.throws(() => store.connect(), /database is locked/);
  } finally {
    exec.mock.restore();
    prepare.mock.restore();
  }
  assert.ok(!existsSync(db + ".corrupt"));
});

test("open corrupt file gives one line", { skip: process.platform !== "win32" && "only Windows blocks the rename of an open file" }, async (t) => {
  const { app, close, db, recovered } = await setup(t);
  close();
  writeFileSync(db, garbage);
  const script = join(app.root, "src", "main.ts");
  const call = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "useit_status" } });
  // SQLite opens without delete sharing; Node's own open would let the rename through.
  const holder = new DatabaseSync(db);
  let cli, server;
  try {
    cli = await run(["status"], { script });
    server = await run(["mcp"], { script, input: call + "\n" });
  } finally {
    holder.close();
  }
  assert.deepEqual([cli.status, cli.stdout, cli.stderr.split("\n").length - 1], [1, "", 1]);
  const { result } = JSON.parse(server.stdout) as { result: { isError: boolean; content: { text: string }[] } };
  assert.ok(result.isError);
  for (const text of [cli.stderr, result.content[0]?.text ?? ""]) {
    assert.match(text, /^The useit catalog is damaged .*Close other sessions that use useit/);
  }
  assert.doesNotMatch(server.stderr, /Traceback|\n\s+at /);
  recovered();
});

test("two processes recover once", async (t) => {
  const { tmp, app, close, db, recovered } = await setup(t);
  close();
  writeFileSync(db, garbage);
  const store = pathToFileURL(join(app.root, "src", "store", "index.ts")).href;
  const script = write(tmp, "job.mts", `import { connect, stats } from ${JSON.stringify(store)};
console.log(Number(stats(connect()).by_origin.installed));
`);
  for (const job of await Promise.all([0, 1, 2].map(() => run([], { script })))) {
    assert.deepEqual([job.stdout.trim(), job.stderr], ["1", ""]);
  }
  assert.ok(readFileSync(db + ".corrupt").includes("not a database"));
  recovered();
});
