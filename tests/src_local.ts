import assert from "node:assert/strict";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { indexLocal } from "../src/local.ts";
import { connect } from "../src/store/index.ts";
import { appCopy, defer, tempHome, write, writeSkill } from "./helpers.ts";

type Local = typeof import("../src/local.ts");

function open(t: TestContext) {
  const tmp = tempHome(t);
  const conn = connect();
  defer(t, () => conn.close());
  const ids = (): Set<unknown> => new Set(conn.prepare("SELECT id FROM items").all().map((row) => row["id"]));
  return { tmp, conn, ids };
}

test("index local", (t) => {
  const { tmp, conn, ids } = open(t);
  writeSkill(tmp, "claude/skills/one/SKILL.md", "one");
  writeSkill(tmp, "claude/skills/manual/SKILL.md", "manual", "Does things", "disable-model-invocation: true\n");
  writeSkill(tmp, "claude/agents/one.md", "one");
  writeSkill(tmp, "config/opencode/skills/group/deep/SKILL.md", "deep");
  for (const version of ["1.0", "2.0"]) writeSkill(tmp, `claude/plugins/cache/m/p/${version}/skills/s/SKILL.md`, `s${version[0]}`);
  writeSkill(tmp, "claude/plugins/cache/m/off/1/skills/s/SKILL.md", "off");
  write(tmp, "claude/plugins/cache/m/p/2.0/.claude-plugin/plugin.json", '{"name": "plug", "skills": "./more/"}');
  writeSkill(tmp, "claude/plugins/cache/m/p/2.0/more/x/SKILL.md", "x");
  write(tmp, "claude/settings.json", JSON.stringify({ enabledPlugins: { "p@m": true, "off@m": false } }));
  const cache = join(tmp, "claude/plugins/cache/m");
  write(tmp, "claude/plugins/installed_plugins.json", JSON.stringify({ plugins: {
    "p@m": [{ scope: "user", installPath: join(cache, "p/2.0") }],
    "off@m": [{ scope: "user", installPath: join(cache, "off/1") }],
  } }));
  assert.equal(indexLocal(conn), 5);
  assert.deepEqual(ids(), new Set(["installed/one", "installed/one@agent", "installed/deep",
    "installed/plug:s2", "installed/plug:x"]));
  unlinkSync(join(tmp, "claude/skills/one/SKILL.md"));
  indexLocal(conn);
  assert.ok(ids().has("installed/one"));
  assert.ok(!ids().has("installed/one@agent"));
});

test("one bad step or entry does not stop the rest", async (t) => {
  const { tmp, conn, ids } = open(t);
  write(tmp, "claude/settings.json", '{"enabledPlugins": {"p@m": true, "q@m": true}}');
  writeSkill(tmp, "claude/plugins/cache/q/skills/good/SKILL.md", "good");
  write(tmp, "claude/plugins/installed_plugins.json", JSON.stringify({ plugins: {
    "p@m": ["bad", 5, { installPath: 5 }], "q@m": [{ installPath: join(tmp, "claude/plugins/cache/q") }],
  } }));
  assert.equal(indexLocal(conn), 1);
  conn.exec("DELETE FROM items");

  const app = appCopy(tmp);
  writeSkill(app.root, "bundled/a/SKILL.md", "a");
  write(app.root, "bundled/index.json", JSON.stringify([{ id: "o/r/a", kind: "skill", name: "a", description: "d",
    origin: "bundled", path: "a/SKILL.md" }]));
  const { indexAll } = await app.load<Local>("local.ts");
  // The first database call belongs to the first step, indexLocal; make that one fail.
  let failed = false;
  for (const method of ["exec", "prepare"] as const) {
    const real = conn[method].bind(conn) as (sql: string) => never;
    t.mock.method(conn, method, (sql: string) => {
      if (failed) return real(sql);
      failed = true;
      throw new TypeError("boom");
    });
  }
  const stderr = t.mock.method(process.stderr, "write", () => true);
  indexAll(conn);
  stderr.mock.restore();
  t.mock.restoreAll();
  assert.ok(stderr.mock.callCount() > 0);
  assert.deepEqual(ids(), new Set(["o/r/a"]));
});

test("index bundled stays in its folder", async (t) => {
  const { tmp, conn, ids } = open(t);
  const app = appCopy(tmp);
  writeSkill(app.root, "bundled/skills/o__r/a/SKILL.md", "a");
  writeSkill(app.root, "outside.md", "b");
  const entry = { id: "o/r/a", kind: "skill", name: "a", description: "d", origin: "bundled",
    path: "skills/o__r/a/SKILL.md", sha: "ignored" };
  write(app.root, "bundled/index.json", JSON.stringify([entry, { ...entry, id: "o/r/b", path: "../outside.md" }]));
  const { indexBundled } = await app.load<Local>("local.ts");
  assert.equal(indexBundled(conn), 1);
  assert.deepEqual(ids(), new Set(["o/r/a"]));
  writeSkill(app.root, "bundled/skills/o__r/c/SKILL.md", "c");
  write(app.root, "bundled/index.json", JSON.stringify([{ ...entry, id: "o/r/c", path: "skills/o__r/c/SKILL.md" }]));
  indexBundled(conn);
  assert.deepEqual(ids(), new Set(["o/r/c"]), "what left the bundle leaves the catalog");
});
