import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { setup as fixture, skill } from "./download_fixture.ts";
import { defer, run, setEnv, write } from "./helpers.ts";

// Loaded into the process and its threads: skills.sh is served from here, and the answer waits while a file exists.
const OFFLINE = `
import { existsSync } from "node:fs";
import net from "node:net";
net.Socket.prototype.connect = () => { throw new Error("network access in a test"); };
const page = (...locs) => new Response(locs.map((loc) => "<loc>" + loc + "</loc>").join(""));
globalThis.fetch = async (input, { signal } = {}) => {
  while (existsSync(process.env.USEIT_TEST_HOLD)) {
    signal?.throwIfAborted();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const url = String(input);
  if (url === "https://www.skills.sh/sitemap.xml") return page("https://www.skills.sh/sitemap-skills-1.xml");
  if (url === "https://www.skills.sh/sitemap-skills-1.xml") return page("https://www.skills.sh/o/r/fake-lint");
  throw new TypeError("unexpected URL " + url);
};
`;
// Windows cannot send Ctrl+C to a single process, so a line on stdin stands for it.
const DRIVER = `
import { main } from "./src/cli.ts";
process.stdin.once("data", () => { process.stdin.destroy(); process.emit("SIGINT"); });
process.exitCode = await main(["web", "--no-open"]);
`;

async function setup(t: Parameters<typeof fixture>[0]) {
  const s = await fixture(t);
  const hold = write(s.tmp, "hold", "");
  setEnv(t, { USEIT_TEST_HOLD: hold });
  const settings = join(s.app.root, "src", "download", "settings.ts");
  writeFileSync(settings, readFileSync(settings, "utf8").replace("minFree: 2_000_000_000", "minFree: 0"));
  for (const name of ["sickn33/agentic-awesome-skills", "wshobson/agents", "Yeachan-Heo/oh-my-claudecode"]) {
    s.repo(name, { [`skills/${name.slice(0, 4)}/SKILL.md`]: skill(name.slice(0, 4), `Body of ${name}.`) });
  }
  s.repo("o/r", { "fake-lint/SKILL.md": skill("fake-lint") });

  const offline = write(s.app.root, "offline.mjs", OFFLINE);
  // Windows itself writes "Path", a shell can change that to "PATH".
  const env = Object.fromEntries(Object.entries(process.env)
    .map(([name, value]) => [process.platform === "win32" && /^path$/i.test(name) ? "Path" : name, value]));
  const child = spawn(process.execPath, ["--import", pathToFileURL(offline).href, write(s.app.root, "driver.mjs", DRIVER)], { env, windowsHide: true });
  // SIGTERM only stops the server: the driver still listens on stdin and would keep this process alive too.
  defer(t, () => void child.kill("SIGKILL"));
  let output = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
  const ended = new Promise<number | null>((resolve) => child.on("close", resolve));
  const url = await new Promise<string>((resolve, reject) => {
    void ended.then(() => reject(new Error(`useit web ended: ${output}`)));
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      const found = /http:\/\/\S+/.exec(output);
      if (found) resolve(found[0]);
    });
  });
  const [base = "", token = ""] = url.split("/#token=");
  const call = async (path: string, method = "GET", body?: unknown) => {
    const answer = await fetch(base + path, {
      method, headers: { "X-Useit-Token": token, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: answer.status, json: (await answer.json()) as any };
  };
  const until = async (state: string) => {
    for (;;) {
      const { json } = await call("/api/download");
      if (json.state === state) return json;
      assert.ok(["running", "stopping"].includes(json.state), JSON.stringify(json));
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  };
  return { ...s, hold, call, until, ended, token, interrupt: () => child.stdin.end("stop\n"), output: () => output };
}

const release = (file: string) => rmSync(file, { force: true });

test("a download starts although another process checks the lock", async (t) => {
  const s = await fixture(t);
  const { lock } = await s.app.load<typeof import("../src/download/lock.ts")>("download/lock.ts");
  const checker = new Worker(
    `const { parentPort, workerData } = require("node:worker_threads");
    import(workerData).then(({ lock }) => { const unlock = lock(); parentPort.postMessage(""); setTimeout(unlock, 60); });`,
    { eval: true, workerData: pathToFileURL(join(s.app.root, "src", "download", "lock.ts")).href },
  );
  const exited = once(checker, "exit");
  await once(checker, "message");
  assert.throws(() => lock(0), /another useit download is running/);
  lock()();
  await exited;
});

test("web downloads in the background, one at a time across processes", async (t) => {
  const s = await setup(t);
  const { lock } = await s.app.load<typeof import("../src/download/lock.ts")>("download/lock.ts");
  assert.equal((await s.call("/api/download")).json.state, "idle");
  for (const target of [0, -1, 1.5, "5", null, 1e9]) assert.equal((await s.call("/api/download", "POST", { target })).status, 400);

  const unlock = lock();
  assert.equal((await s.call("/api/status")).json.downloadRunning, true);
  const other = await s.call("/api/download", "POST", { target: 4 });
  assert.deepEqual([other.status, other.json.error.code], [409, "running"]);
  unlock();

  const started = await s.call("/api/download", "POST", { target: 4 });
  assert.deepEqual([started.status, started.json.state, started.json.target], [202, "running", 4]);
  const second = await s.call("/api/download", "POST", { target: 4 });
  assert.deepEqual([second.status, second.json.error.code], [409, "running"]);
  const isFree = () => {
    try {
      lock()();
      return true;
    } catch {
      return false;
    }
  };
  while (isFree()) {
    const { json } = await s.call("/api/download");
    assert.equal(json.state, "running", json.message);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.throws(() => lock(), /another useit download is running/);
  assert.equal((await s.call("/api/items")).status, 200);

  assert.equal((await s.call("/api/download/stop", "POST")).status, 202);
  assert.equal((await s.until("idle")).message, "stopped");
  assert.equal((await s.call("/api/status")).json.downloadRunning, false);

  release(s.hold);
  const plan = (await s.call("/api/download/plan?target=4")).json;
  assert.deepEqual([plan.listed, plan.installed, plan.destination], [1, 0, s.downloads]);
  assert.ok(plan.repos >= 4 && plan.estimatedBytes > 0);
  assert.equal((await s.call("/api/download", "POST", { target: 4 })).status, 202);
  const done = await s.until("done");
  assert.deepEqual([done.installed, done.added, done.reposDone, done.failed], [4, 4, 4, {}]);
  assert.match(done.current, /^\S+\/\S+: 1 skills$/);
  assert.equal((await s.call("/api/items?origin=downloaded")).json.total, 4);

  s.interrupt();
  assert.equal(await s.ended, 0);
  assert.equal(s.output().split(s.token).length, 2, "the token is in one line only");
});

test("web stops a running download before it ends", async (t) => {
  const s = await setup(t);
  assert.equal((await s.call("/api/download", "POST", { target: 4 })).status, 202);
  s.interrupt();
  assert.equal(await s.ended, 0, s.output());
  assert.doesNotMatch(s.output(), /Error/);
  assert.deepEqual(readdirSync(s.downloads), []);
  release(s.hold);
  assert.equal((await s.runPlan(1, "o/r")).installed, 1);
});

test("web checks the port", async (t) => {
  const s = await setup(t);
  for (const port of ["0", "65536", "x", "-1", "1e3"]) assert.equal((await run(["web", "--no-open", "--port", port])).status, 2, port);
  const { port } = new URL(s.output().match(/http:\S+/)![0]);
  const taken = await run(["web", "--no-open", "--port", port]);
  assert.equal(taken.status, 1);
  assert.match(taken.stderr, /is in use/);
});
