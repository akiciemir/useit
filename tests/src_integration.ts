import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { API } from "typescript/sync";
import { ROOT } from "./helpers.ts";

const PROMPT = "Write a Kubernetes manifest for a web deployment with resource limits";
const MAIN = join(ROOT, "dist", "main.js");

interface BundleEntry { id: string; kind: string; repo: string; path: string; license: string }
interface HookOutput { additionalContext?: string; permissionDecision?: string }
interface Reply { id: number; result: { isError?: boolean; content: { text: string }[]; serverInfo: { version: string } } }

const json = <T>(path: string): T => JSON.parse(readFileSync(join(ROOT, path), "utf8")) as T;
const sources = (folder: string, ending: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(ending) && !name.endsWith(".d.ts"))
    .map((name) => name.slice(0, -ending.length).replaceAll("\\", "/"))
    .sort();

// tsconfig.web.json compiles the page and what it imports into a folder of its own.
const PAGE = /^(?:web\/client\/|packages\/markdown\/|types$)/;

// File times do not survive a checkout, so dist/ is compared by content, in memory: nothing is written.
function assertDistIsCurrent(): void {
  assert.ok(existsSync(MAIN), "dist/ is missing: run `npm run build` before the tests");
  const stale = "dist/ does not match src/: run `npm run build`";
  const modules = sources("src", ".ts");
  const outputs = [
    ...modules.filter((name) => !name.startsWith("web/client/")).map((name) => ({ name, output: name })),
    ...modules.filter((name) => PAGE.test(name)).map((name) => ({ name, output: `web/client/${name}` })),
  ];
  assert.deepEqual(sources("dist", ".js"), outputs.map(({ output }) => output).sort(), stale);
  const api = new API({});
  try {
    const { options } = api.parseConfigFile(join(ROOT, "tsconfig.json").replaceAll("\\", "/"));
    for (const { name, output } of outputs) {
      const source = readFileSync(join(ROOT, "src", `${name}.ts`), "utf8");
      // transpileModule cannot see package.json, so "nodenext" would give CommonJS here.
      const { outputText } = api.transpileModule(source, {
        fileName: `${name}.ts`,
        compilerOptions: { ...options, module: 99 /* ESNext */ },
      });
      assert.ok(readFileSync(join(ROOT, "dist", `${output}.js`), "utf8") === outputText, `${stale} (${name}.ts)`);
    }
  } finally {
    api.close();
  }
}

const bundled = existsSync(join(ROOT, "bundled", "index.json"));

describe("the whole path through dist/", { skip: !bundled && "the bundle is not built" }, () => {
  let folder = "";
  let home = "";
  let env: NodeJS.ProcessEnv = {};
  let indexed = "";

  const useit = (args: string[], input = ""): string => {
    const done = spawnSync(process.execPath, [MAIN, ...args], {
      input, env, encoding: "utf8", timeout: 300_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    });
    assert.equal(done.status, 0, `useit ${args.join(" ")} failed: ${done.error ?? done.stderr}`);
    return done.stdout;
  };

  before(() => {
    assertDistIsCurrent();
    folder = mkdtempSync(join(tmpdir(), "useit-test-"));
    home = join(folder, "home");
    env = {
      ...process.env, USEIT_HOME: home, CLAUDE_CONFIG_DIR: join(folder, "claude"),
      XDG_CONFIG_HOME: join(folder, "config"),
    };
    // Indexed up front, so no assertion waits for the background index of the server.
    indexed = useit(["index"]);
  });
  after(() => {
    if (folder) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const hook = (session: string, event: object): HookOutput | null => {
    const reply = useit(["hook"], JSON.stringify({ session_id: session, ...event }));
    return reply.trim() ? (JSON.parse(reply) as { hookSpecificOutput: HookOutput }).hookSpecificOutput : null;
  };
  const prompt = (session: string) => hook(session, { hook_event_name: "UserPromptSubmit", prompt: PROMPT });
  const tool = (session: string, name: string, input: object) =>
    hook(session, { hook_event_name: "PreToolUse", tool_name: name, tool_input: input });

  const server = (...calls: [string, object][]) => {
    const requests: [string, object][] = [
      ["initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } }],
      ...calls.map(([name, args]): [string, object] => ["tools/call", { name, arguments: args }]),
    ];
    const lines = requests.map(([method, params], id) => JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    const replies = useit(["mcp"], lines.join("\n")).trim().split("\n").map((line) => JSON.parse(line) as Reply);
    assert.deepEqual(replies.map((reply) => reply.id), requests.map((_, id) => id));
    for (const reply of replies.slice(1)) assert.equal(reply.result.isError, false, JSON.stringify(reply));
    return { info: replies[0]!.result, texts: replies.slice(1).map((reply) => reply.result.content[0]!.text) };
  };

  test("bundle search and load", () => {
    const bundle = json<BundleEntry[]>("bundled/index.json");
    assert.ok(indexed.includes(`${bundle.length} bundled`), indexed);
    const [found = "", status = ""] = server(
      ["useit_search", { query: "kubernetes manifest", kind: "skill" }], ["useit_status", {}],
    ).texts;
    assert.equal((JSON.parse(status) as { total: number }).total, bundle.length);
    const id = /^- (\S+) \(skill, bundled/m.exec(found)?.[1];
    const item = bundle.find((entry) => entry.id === id);
    assert.ok(item, found);
    const [loaded = ""] = server(["useit_load", { id }]).texts;
    assert.ok(loaded.includes(item.license), loaded);
    assert.ok(loaded.includes(dirname(join(ROOT, "bundled", item.path))), loaded);
  });

  test("prompt then one denial", () => {
    const hint = prompt("denied")?.additionalContext ?? "";
    const id = /^- (\S+): \[/m.exec(hint)?.[1];
    assert.ok(id, hint);
    server(["useit_load", { id }]);
    assert.equal(tool("denied", "Read", { file_path: "a.yaml" }), null);
    assert.equal(tool("denied", "Edit", { file_path: "a.yaml" })?.permissionDecision, "deny");
    assert.equal(tool("denied", "Edit", { file_path: "a.yaml" }), null);
  });

  test("edit passes after a useit call", () => {
    assert.notEqual(prompt("ready"), null);
    assert.equal(tool("ready", "mcp__plugin_useit_useit__useit_load", { id: "x" }), null);
    assert.equal(tool("ready", "Write", { file_path: "a.yaml" }), null);
  });

  test("mode off is silent", (t) => {
    const config = join(home, "config.json");
    writeFileSync(config, '{"mode": "off"}');
    t.after(() => rmSync(config));
    assert.equal(prompt("off"), null);
    assert.equal(tool("off", "Edit", { file_path: "a.yaml" }), null);
  });

  test("one version everywhere", () => {
    const { version } = json<{ version: string }>("package.json");
    const plugin = json<{ version: string }>(".claude-plugin/plugin.json");
    assert.deepEqual([server().info.serverInfo.version, plugin.version], [version, version]);
  });

  test("readme counts match the bundle", () => {
    const bundle = json<BundleEntry[]>("bundled/index.json");
    const agents = bundle.filter((entry) => entry.kind === "agent").length;
    const repos = new Set(bundle.map((entry) => entry.repo)).size;
    const skills = (bundle.length - agents).toLocaleString("en-US");
    assert.ok(readFileSync(join(ROOT, "README.md"), "utf8").includes(`${skills} skills and ${agents} agents from ${repos} `));
    const turkish = `${repos} GitHub deposundan ${skills} skill ve ${agents} ajan`.replaceAll(",", ".");
    assert.ok(readFileSync(join(ROOT, "README.tr.md"), "utf8").includes(turkish), turkish);
  });
});
