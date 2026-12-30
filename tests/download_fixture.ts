// Local git repos stand in for GitHub, everything else is the real code.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs, { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { appCopy, defer, setEnv, tempHome } from "./helpers.ts";

export type Content = string | Buffer | [mode: string, data: string];
export type Job = string | [repo: string, skills: string[]];

export function skill(name: string, body = "Use it to lint the project files."): string {
  return `---\nname: ${name}\ndescription: ${name} helps with code\n---\n${body}\n`;
}

// Git does not accept the device path that os.devNull gives on Windows.
const NO_CONFIG = process.platform === "win32" ? "NUL" : "/dev/null";

type FsName = "renameSync" | "writeFileSync";

/** Replaces a function of node:fs for the modules that import it by name. Returns the undo. */
export function patchFs<Name extends FsName>(t: TestContext, name: Name, make: (real: (typeof fs)[Name]) => (typeof fs)[Name]) {
  const mock = t.mock.method(fs, name, make(fs[name]));
  syncBuiltinESMExports();
  const undo = (): void => {
    mock.mock.restore();
    syncBuiltinESMExports();
  };
  defer(t, undo);
  return undo;
}

export async function setup(t: TestContext) {
  const tmp = tempHome(t);
  const remotes = join(tmp, "remotes");
  const config = join(tmp, "gitconfig");
  const trace = join(tmp, "trace.jsonl");
  const rewrite = (from: string, to: string): string => `[url "${to}"]\n\tinsteadOf = ${from}\n`;
  writeFileSync(config, rewrite("https://github.com/", `${pathToFileURL(remotes).href}/`));
  setEnv(t, {
    GIT_CONFIG_GLOBAL: config, GIT_TRACE2_EVENT: trace, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1",
  });
  mkdirSync(join(tmp, "home"));

  const app = appCopy(tmp);
  const download = await app.load<typeof import("../src/download/index.ts")>("download/index.ts");
  const settings = await app.load<typeof import("../src/download/settings.ts")>("download/settings.ts");
  const catalog = await app.load<typeof import("../src/download/catalog.ts")>("download/catalog.ts");
  const store = await app.load<typeof import("../src/store/index.ts")>("store/index.ts");
  settings.limits.backoffSeconds = [0];
  settings.limits.minFree = 0;
  const downloads = join(tmp, "home", "skills");

  function repo(name: string, files: Record<string, Content>): void {
    const folder = join(remotes, `${name}.git`);
    mkdirSync(folder, { recursive: true });
    const git = (args: string[], input: string | Buffer = ""): string => {
      const done = spawnSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@example.com",
        "-c", "core.protectNTFS=false", ...args],
      { input, windowsHide: true, env: { ...process.env, GIT_CONFIG_GLOBAL: NO_CONFIG, GIT_TRACE2_EVENT: "0" } });
      assert.equal(done.status, 0, String(done.stderr));
      return String(done.stdout).trim();
    };
    git(["init", "-q", "--bare"]);
    git(["config", "uploadpack.allowFilter", "true"]);
    git(["config", "uploadpack.allowAnySHA1InWant", "true"]);
    const lines = Object.entries(files).map(([path, content]) => {
      const [mode, data] = Array.isArray(content) ? content : ["100644", content];
      return `${mode} ${git(["hash-object", "-w", "--stdin"], data)}\t${path}\n`;
    });
    git(["update-index", "--index-info"], lines.join(""));
    git(["update-ref", "HEAD", git(["commit-tree", git(["write-tree"]), "-m", "x"])]);
  }

  function work(target: number, jobs: Job[]) {
    const repos = jobs.map((job) => (typeof job === "string" ? { repo: job } : { repo: job[0], skills: job[1] }));
    return { target, repos, listed: 0, installed: 0, estimatedBytes: 0, destination: downloads };
  }

  const runPlan = (target: number, ...jobs: Job[]) => download.run({ target, work: work(target, jobs) });

  /** The repos git was asked to clone since the last call of forget(). */
  function asked(): string[] {
    if (!existsSync(trace)) return [];
    return readFileSync(trace, "utf8").split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string; argv?: string[] })
      .filter((event) => event.event === "start" && event.argv?.includes("clone"))
      .map((event) => event.argv!.at(-2)!.replace("https://github.com/", "").replace(/\.git$/, ""));
  }
  const forget = (): void => writeFileSync(trace, "");

  /** Makes these repos answer with an HTTP status, from a server on this machine. */
  async function answer(statuses: Record<string, number>): Promise<void> {
    const server = createServer((request, response) => {
      response.writeHead(Number(request.url!.split("/")[1])).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    defer(t, () => {
      server.closeAllConnections();
      server.close();
    });
    const { port } = server.address() as AddressInfo;
    for (const [name, status] of Object.entries(statuses)) {
      const url = `http://127.0.0.1:${port}/${status}/${name}.git`;
      fs.appendFileSync(config, rewrite(`https://github.com/${name}.git`, url));
    }
  }

  function withStore<T>(use: (conn: ReturnType<typeof store.connect>) => T): T {
    const conn = store.connect();
    try {
      return use(conn);
    } finally {
      conn.close();
    }
  }

  const ids = (): string[] => withStore((conn) =>
    conn.prepare("SELECT id FROM items WHERE origin = 'downloaded' ORDER BY id").all().map((row) => String(row["id"])));

  function assertAgrees(count: number): void {
    assert.equal(ids().length, count);
    for (const id of ids()) {
      const path = withStore((conn) => store.get(conn, id))!.path;
      assert.ok(statSync(path, { throwIfNoEntry: false })?.isFile(), id);
    }
  }

  /** Two of four skills installed, so the next run with a higher target fetches the repo again. */
  async function partial(extra: Record<string, Content> = {}): Promise<string> {
    const files = Object.fromEntries([0, 1, 2, 3].map((i) => [`s${i}/SKILL.md`, skill(`s${i}`, `Body ${i}.`)]));
    repo("o/r", { ...files, ...extra });
    assert.equal((await runPlan(2, "o/r")).installed, 2);
    return join(downloads, "o__r");
  }

  return {
    t, tmp, app, download, settings, catalog, store, downloads,
    repo, work, runPlan, asked, forget, answer, withStore, ids, assertAgrees, partial,
  };
}
