// What must survive a download: the files of the user and the skills already installed.
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import {
  closeSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { patchFs, setup, skill } from "./download_fixture.ts";

const read = (path: string): string => readFileSync(path, "utf8");
const failure = (code: string): Error => Object.assign(new Error("disk"), { code });

test("download never removes files of the user", async (t) => {
  const s = await setup(t);
  const folder = await s.partial();
  const mine = [
    join(s.tmp, "home", "tmp-notes", "thesis.txt"), join(s.downloads, "tmp-x", "a.txt"),
    join(s.downloads, "o__other", "a.txt"), join(folder, "s0", "notes.txt"),
  ];
  s.repo("o/other", { "a/SKILL.md": skill("a") });
  for (const path of mine) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "mine");
  }
  const result = await s.runPlan(9, "o/r", "o/other");
  assert.deepEqual(Object.keys(result.failed).sort(), ["o/other", "o/r"]);
  assert.deepEqual(mine.map(read), ["mine", "mine", "mine", "mine"]);
  unlinkSync(mine[3]!);
  writeFileSync(join(folder, "s0", "SKILL.md"), "edited");
  assert.ok("o/r" in (await s.runPlan(9, "o/r")).failed);
  assert.equal(read(join(folder, "s0", "SKILL.md")), "edited");
});

test("download is not blocked by files made by tools", async (t) => {
  const s = await setup(t);
  const folder = await s.partial();
  for (const name of ["s0/__pycache__/x.cpython-314.pyc", ".DS_Store", "s0/Thumbs.db", "s1/desktop.ini"]) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), "x");
  }
  assert.equal((await s.runPlan(4, "o/r")).installed, 4);
});

test("download uses an unfinished folder again", async (t) => {
  const s = await setup(t);
  s.repo("o/r", { "a/SKILL.md": skill("a") });
  s.repo("o/two", { "b/SKILL.md": skill("b", "Body B.") });
  for (const name of ["o__r", "o__two"]) mkdirSync(join(s.downloads, name), { recursive: true });
  writeFileSync(join(s.downloads, "o__r", "_manifest.part"), "{");
  assert.equal((await s.runPlan(5, "o/r", "o/two")).installed, 2);
});

test("download keeps a file added while it runs", async (t) => {
  const s = await setup(t);
  const folder = await s.partial();
  let added = false;
  patchFs(t, "writeFileSync", (real) => (file, data, options) => {
    if (typeof options === "object" && options?.flag === "wx" && !added) {
      added = true;
      real(join(folder, "my-notes.md"), "mine");
    }
    real(file, data, options);
  });
  assert.ok("o/r" in (await s.runPlan(4, "o/r")).failed);
  assert.ok(added);
  assert.equal(read(join(folder, "my-notes.md")), "mine");
  s.assertAgrees(2);
});

test("download keeps the installed skills when fetching again fails", async (t) => {
  const s = await setup(t);
  // The extra file makes a second blob fetch, for the files of the chosen folders.
  await s.partial({ "s0/extra.md": "more" });
  const stages: Record<string, () => () => void> = {
    "folder files": () => {
      const real = childProcess.spawn;
      let fetches = 0;
      const mock = t.mock.method(childProcess, "spawn", ((command: string, args: string[], options: object) => {
        if (args.includes("fetch") && ++fetches === 2) throw failure("EIO");
        return real(command, args, options);
      }) as typeof childProcess.spawn);
      syncBuiltinESMExports();
      return () => {
        mock.mock.restore();
        syncBuiltinESMExports();
      };
    },
    install: () => patchFs(t, "writeFileSync", (real) => (file, data, options) => {
      if (typeof options === "object" && options?.flag === "wx") throw failure("ENOSPC");
      real(file, data, options);
    }),
    manifest: () => patchFs(t, "writeFileSync", (real) => (file, data, options) => {
      if (basename(String(file)) === "_manifest.part") throw failure("EIO");
      real(file, data, options);
    }),
    swap: () => patchFs(t, "renameSync", (real) => (from, to) => {
      if (basename(String(to)) === "o__r" && basename(dirname(String(from))).startsWith(s.settings.SCRATCH)) {
        throw failure("EIO");
      }
      real(from, to);
    }),
  };
  for (const [stage, broken] of Object.entries(stages)) {
    const undo = broken();
    const result = await s.runPlan(4, "o/r");
    undo();
    assert.equal(result.installed, 2, stage);
    assert.ok("o/r" in result.failed, stage);
    s.assertAgrees(2);
  }
  assert.equal((await s.runPlan(4, "o/r")).installed, 4);
  s.assertAgrees(4);
});

test("download keeps the old folder when a rename fails", async (t) => {
  const s = await setup(t);
  await s.partial();
  for (const blocked of ["o__r", "build"]) {
    let hits = 0;
    const undo = patchFs(t, "renameSync", (real) => (from, to) => {
      const hit = blocked === "o__r"
        ? basename(String(from)) === "o__r"
        : basename(dirname(String(from))).startsWith(s.settings.SCRATCH);
      if (hit) {
        hits++;
        throw failure("EPERM");
      }
      real(from, to);
    });
    assert.equal((await s.runPlan(4, "o/r")).installed, 2, blocked);
    undo();
    assert.ok(hits > 0, blocked);
    s.assertAgrees(2);
    assert.deepEqual(readdirSync(s.downloads), ["o__r"]);
  }
});

test("download keeps the old folder when a file is open", {
  skip: process.platform !== "win32" && "only Windows blocks the rename",
}, async (t) => {
  const s = await setup(t);
  const folder = await s.partial();
  const handle = openSync(join(folder, "s0", "SKILL.md"), "r");
  try {
    assert.equal((await s.runPlan(4, "o/r")).installed, 2);
  } finally {
    closeSync(handle);
  }
  s.assertAgrees(2);
});

test("download repairs a killed run", async (t) => {
  const s = await setup(t);
  const folder = await s.partial();
  renameSync(folder, join(s.downloads, s.settings.REPLACED + "o__r"));
  mkdirSync(join(s.downloads, s.settings.SCRATCH + "x"));
  assert.equal((await s.runPlan(2, "o/r")).installed, 2);
  assert.deepEqual(readdirSync(s.downloads), ["o__r"]);
  s.assertAgrees(2);
});

// Ctrl+C reaches run() as an aborted signal; an error from the progress callback takes the same way out.
for (const way of ["signal", "callback"]) {
  test(`download interrupted by the ${way} leaves catalog and disk equal`, async (t) => {
    const s = await setup(t);
    const folder = await s.partial();
    s.repo("o/two", { "t/SKILL.md": skill("t", "Text.") });
    s.withStore((conn) => s.store.upsert(conn, [{
      id: "o/r/ghost", kind: "skill", name: "ghost", description: "x", origin: "downloaded",
      path: join(folder, "ghost"), repo: "", license: "", risk: "safe", installs: 0,
    }]));
    const controller = new AbortController();
    const stop = new Error("interrupted");
    await assert.rejects(s.download.run({
      target: 9,
      work: s.work(9, ["o/r", "o/two"]),
      signal: controller.signal,
      onProgress: () => {
        if (way === "callback") throw stop;
        controller.abort(stop);
      },
    }), (error) => error === stop);
    s.assertAgrees(s.catalog.installed());
    assert.ok(s.catalog.installed() >= 2);
    assert.deepEqual(readdirSync(s.downloads).filter((name) => name.startsWith(".useit-")), []);
  });
}
