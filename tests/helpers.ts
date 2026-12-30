import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Item } from "../src/types.ts";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

const stacks = new WeakMap<TestContext, (() => void)[]>();

// Last in, first out, so a connection closes before its folder is removed.
export function defer(t: TestContext, cleanup: () => void): void {
  let stack = stacks.get(t);
  if (!stack) {
    const created: (() => void)[] = (stack = []);
    stacks.set(t, created);
    t.after(() => {
      for (let step = created.pop(); step; step = created.pop()) step();
    });
  }
  stack.push(cleanup);
}

export function setEnv(t: TestContext, values: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(values)) {
    const old = process.env[name];
    const set = (next: string | undefined): void => {
      if (next === undefined) delete process.env[name];
      else process.env[name] = next;
    };
    set(value);
    defer(t, () => set(old));
  }
}

/** A temporary folder with USEIT_HOME, CLAUDE_CONFIG_DIR and XDG_CONFIG_HOME inside it. */
export function tempHome(t: TestContext): string {
  const tmp = mkdtempSync(join(tmpdir(), "useit-test-"));
  defer(t, () => rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  setEnv(t, {
    USEIT_HOME: join(tmp, "home"),
    CLAUDE_CONFIG_DIR: join(tmp, "claude"),
    XDG_CONFIG_HOME: join(tmp, "config"),
  });
  return tmp;
}

/** Moves the user's home to tmp/user, so ~/.claude and ~/.config/opencode resolve inside it. */
export function tempUserHome(t: TestContext, tmp: string): string {
  const user = join(tmp, "user");
  mkdirSync(user, { recursive: true });
  setEnv(t, { HOME: user, USERPROFILE: user, CLAUDE_CONFIG_DIR: undefined, XDG_CONFIG_HOME: undefined });
  return user;
}

export function makeItem(name: string, description: string, extra: Partial<Item> = {}): Item {
  const repo = extra.repo ?? "o/r";
  return {
    id: `${repo}/${name}`, kind: "skill", name, description, origin: "downloaded",
    path: "x", repo, license: "", risk: "safe", installs: 0, ...extra,
  };
}

export function write(tmp: string, path: string, text: string): string {
  const full = join(tmp, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text, "utf8");
  return full;
}

export function writeSkill(tmp: string, path: string, name: string, description = "Does things", extra = ""): string {
  return write(tmp, path, `---\nname: ${name}\ndescription: ${description}\n${extra}---\nBody\n`);
}

/** A copy of src/ under tmp/app, so that bundledDir() there is tmp/app/bundled. */
export function appCopy(tmp: string): { root: string; load: <T>(module: string) => Promise<T> } {
  const root = join(tmp, "app");
  cpSync(join(ROOT, "src"), join(root, "src"), { recursive: true });
  write(root, "package.json", '{"type": "module"}');
  return { root, load: <T>(module: string) => import(pathToFileURL(join(root, "src", module)).href) as Promise<T> };
}

export interface Run { status: number | null; stdout: string; stderr: string }

/** Runs a script (src/main.ts by default) with the current environment. */
export function run(args: string[], options: { script?: string; input?: string; cwd?: string } = {}): Promise<Run> {
  const script = options.script ?? join(ROOT, "src", "main.ts");
  const child = spawn(process.execPath, [script, ...args], { cwd: options.cwd ?? ROOT, windowsHide: true, timeout: 120_000 });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  child.stdin.on("error", () => {});
  child.stdin.end(options.input ?? "");
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}
