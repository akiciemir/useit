import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { connect, upsert } from "../src/store/index.ts";
import type { Item } from "../src/types.ts";

const SERVER = new URL("../src/server.ts", import.meta.url).href;
const META = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

// eslint-disable-next-line -- replies are checked field by field
type Json = any;

function item(fields: Pick<Item, "id" | "kind" | "name" | "description" | "path"> & Partial<Item>): Item {
  return { origin: "downloaded", repo: "", license: "", risk: "safe", installs: 0, ...fields };
}

describe("server", () => {
  let tmp: string;
  let env: NodeJS.ProcessEnv;
  let server: ChildProcessWithoutNullStreams;
  let closed: Promise<number | null>;
  let lines: AsyncIterator<string>;
  let errors: Buffer[];

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "useit-server-"));
    env = {
      ...process.env,
      USEIT_HOME: join(tmp, "home"),
      CLAUDE_CONFIG_DIR: join(tmp, "claude"),
      XDG_CONFIG_HOME: join(tmp, "config"),
      HOME: join(tmp, "user"),
      USERPROFILE: join(tmp, "user"),
    };
    const skill = join(tmp, "claude/skills/local/SKILL.md");
    mkdirSync(dirname(skill), { recursive: true });
    writeFileSync(skill, "---\nname: local\ndescription: Local zebra helper\n---\nBody", "utf8");
    const body = join(tmp, "reviewer.md");
    writeFileSync(body, "---\nname: reviewer\n---\nTürkçe gövde ✓ ışık", "utf8");

    const saved = process.env["USEIT_HOME"];
    process.env["USEIT_HOME"] = env["USEIT_HOME"];
    try {
      const conn = connect();
      upsert(conn, [
        item({ id: "o/r/reviewer", kind: "agent", name: "reviewer", description: "Reviews giraffes", path: body, repo: "o/r", license: "MIT", risk: "warn" }),
        item({ id: "o/r/gone", kind: "skill", name: "gone", description: "Missing file", path: join(tmp, "gone.md") }),
      ]);
      conn.close();
    } finally {
      if (saved === undefined) delete process.env["USEIT_HOME"];
      else process.env["USEIT_HOME"] = saved;
    }

    // A file, not -e: the indexing worker would inherit --input-type.
    const entry = join(tmp, "serve.mjs");
    writeFileSync(entry, `await (await import(${JSON.stringify(SERVER)})).serve();`, "utf8");
    server = spawn(process.execPath, [entry], { env, windowsHide: true });
    closed = new Promise((resolve) => server.on("close", resolve));
    errors = [];
    server.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    lines = createInterface({ input: server.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  });

  async function within<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`server timed out; stderr: ${Buffer.concat(errors)}`)), 20_000);
    });
    try {
      return await Promise.race([promise, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Every test ends with stdin closed: nothing left on stdout or stderr, exit code 0.
  afterEach(async () => {
    try {
      server.stdin.end();
      const rest: string[] = [];
      const drain = async () => {
        for (let next = await lines.next(); !next.done; next = await lines.next()) rest.push(next.value);
      };
      await within(drain());
      const status = await within(closed);
      assert.deepEqual([rest.join("\n"), Buffer.concat(errors).toString("utf8"), status], ["", "", 0]);
    } finally {
      server.kill();
      rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  function send(raw: string | Buffer): void {
    server.stdin.write(Buffer.concat([Buffer.from(raw), Buffer.from("\n")]));
  }

  async function receive(): Promise<Json> {
    const next = await within(lines.next());
    assert.ok(!next.done, `server closed stdout; stderr: ${Buffer.concat(errors)}`);
    return JSON.parse(next.value);
  }

  async function ask(method: string, params: object = {}, id: number | string = 1): Promise<Json> {
    send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    const reply = await receive();
    assert.deepEqual([reply.jsonrpc, reply.id], ["2.0", id]);
    return reply;
  }

  async function call(name: string, args: object = {}): Promise<[string, boolean]> {
    const { result } = await ask("tools/call", { name, arguments: args });
    return [result.content[0].text, result.isError];
  }

  test("legacy session", async () => {
    const { result } = await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: {} });
    assert.deepEqual([result.protocolVersion, result.capabilities], ["2025-06-18", { tools: {} }]);
    send('{"jsonrpc":"2.0","method":"notifications/initialized"}');
    assert.deepEqual((await ask("ping")).result, {});
    const { tools } = (await ask("tools/list", {}, "abc")).result;
    assert.deepEqual(tools.map((t: Json) => t.name), ["useit_search", "useit_load", "useit_categories", "useit_status"]);
    assert.equal((await ask("initialize", { protocolVersion: "1900-01-01" })).result.protocolVersion, "2025-11-25");
  });

  test("modern requests", async () => {
    let { result } = await ask("server/discover", { _meta: META });
    assert.deepEqual([result.resultType, result.supportedVersions[0]], ["complete", "2026-07-28"]);
    ({ result } = await ask("tools/list", { _meta: META }));
    assert.deepEqual([result.resultType, result.cacheScope], ["complete", "public"]);
    ({ result } = await ask("tools/call", { _meta: META, name: "useit_status" }));
    assert.deepEqual([result.resultType, result.isError], ["complete", false]);
    const old = { ...META, "io.modelcontextprotocol/protocolVersion": "1900-01-01" };
    const { error } = await ask("tools/list", { _meta: old });
    assert.deepEqual([error.code, error.data.requested], [-32022, "1900-01-01"]);
  });

  test("tools", async () => {
    let [text, failed] = await call("useit_search", { query: "gıraffes" });
    assert.ok(text.includes("o/r/reviewer (agent"), text);
    assert.equal(failed, false);
    [text] = await call("useit_load", { id: "o/r/reviewer" });
    for (const part of ["Türkçe gövde ✓ ışık", "MIT", "SAFETY WARNING", "general-purpose subagent"]) {
      assert.ok(text.includes(part), `${part} not in ${text}`);
    }
    assert.ok(!text.includes("name: reviewer"), text);
    [text] = await call("useit_load", { id: "installed/local" });
    assert.ok(text.includes('Skill tool with skill "local"'), text);
    const [, topic = ""] = /o\/r\/reviewer \(agent, downloaded, ([a-z-]+\/[a-z-]+), score/.exec((await call("useit_search", { query: "giraffes" }))[0]) ?? [];
    assert.ok(topic);
    [text] = await call("useit_search", { query: "giraffes", category: topic.split("/")[0]! });
    assert.ok(text.includes("o/r/reviewer"), text);
    [text] = await call("useit_categories", { group: topic.split("/")[0]! });
    assert.match(text, new RegExp(`- ${topic} \\([1-9]`));
    [text] = await call("useit_categories");
    assert.ok(text.split("\n").length > 1 && !text.includes("/"), text);
    [text] = await call("useit_status");
    assert.ok(text.includes('"downloaded": 2'), text);
  });

  test("tool errors", async () => {
    const secret = join(tmp, "home", "catalog.db");
    const cases: [string, object][] = [
      ["useit_load", { id: secret }], ["useit_load", { id: "../../x" }], ["useit_load", {}],
      ["useit_load", { id: "o/r/gone" }], ["useit_search", { query: " " }],
      ["useit_search", { query: "x", limit: 0 }], ["useit_search", { query: "x", kind: "y" }],
      ["useit_search", { query: "x", category: "zzz" }], ["useit_search", { query: "x", category: 1 }],
      ["useit_categories", { group: "zzz" }],
    ];
    for (const [name, args] of cases) {
      assert.equal((await call(name, args))[1], true, `${name} ${JSON.stringify(args)}`);
    }
  });

  test("protocol errors", async () => {
    assert.equal((await ask("tools/call", { name: "nope" })).error.code, -32602);
    for (const name of [[], {}, null, 5]) {
      assert.equal((await ask("tools/call", { name })).error.code, -32602, JSON.stringify(name));
    }
    assert.equal((await ask("nope")).error.code, -32601);
    const raws: [string | Buffer, number][] = [
      ["{broken", -32700], [Buffer.from([0xff]), -32700], ["[]", -32600], ["5", -32600],
    ];
    for (const [raw, code] of raws) {
      send(raw);
      assert.equal((await receive()).error.code, code, String(raw));
    }
  });

  test("messages split inside a character and joined in one chunk", async () => {
    await ask("ping");
    const request = (id: string, method: string) => `${JSON.stringify({ jsonrpc: "2.0", id, method })}\n`;
    const bytes = Buffer.from(request("ış✓😀", "yok/ğ"), "utf8");
    // Cut after the first byte of the 4-byte emoji and inside the 2-byte "ğ".
    const cuts = [0, bytes.indexOf(Buffer.from("😀")) + 1, bytes.indexOf(Buffer.from("ğ")) + 1, bytes.length];
    for (let i = 1; i < cuts.length; i++) {
      server.stdin.write(bytes.subarray(cuts[i - 1], cuts[i]));
      await sleep(100);
    }
    let reply = await receive();
    assert.deepEqual([reply.id, reply.error.code, reply.error.message], ["ış✓😀", -32601, "Method not found: yok/ğ"]);
    server.stdin.write(request("bir", "ping") + request("iki", "ping"));
    for (const id of ["bir", "iki"]) {
      reply = await receive();
      assert.deepEqual([reply.id, reply.result], [id, {}]);
    }
  });
});
