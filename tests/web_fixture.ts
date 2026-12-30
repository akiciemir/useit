import { cpSync } from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import type { TestContext } from "node:test";
import type { Item } from "../src/types.ts";
import { appCopy, makeItem, ROOT, setEnv, tempHome, tempUserHome, write } from "./helpers.ts";

export interface Answer { status: number; headers: IncomingHttpHeaders; text: string; json: any }
export interface Ask { method?: string; headers?: Record<string, string | undefined>; body?: string }

/** A server from a copy of src/ without a bundle, so that the catalog holds only what the test adds. */
export async function setup(t: TestContext, options: { requestMs?: number; catalogMs?: number } = {}) {
  let server: Awaited<ReturnType<typeof import("../src/web/server.ts").start>> | undefined;
  // First, because these hooks run in order and tempHome() adds the one that removes the folder.
  t.after(() => server?.close());
  const tmp = tempHome(t);
  tempUserHome(t, tmp);
  setEnv(t, { CLAUDE_CONFIG_DIR: join(tmp, "claude") });
  const app = appCopy(tmp);
  cpSync(join(ROOT, "catalog"), join(app.root, "catalog"), { recursive: true });
  const { start } = await app.load<typeof import("../src/web/server.ts")>("web/server.ts");
  const store = await app.load<typeof import("../src/store/index.ts")>("store/index.ts");
  const assets = join(tmp, "assets");
  const client = join(tmp, "client");
  write(assets, "index.html", "<!doctype html>page");
  write(assets, "icons/a.svg", "<svg/>");
  write(client, "web/client/main.js", "export {};");
  write(tmp, "secret.txt", "secret");
  server = await start({ port: 0, folders: [["/", assets], ["/client/", client]], ...options });
  const { port } = new URL(server.url);
  const token = server.url.split("#token=")[1]!;

  function ask(path: string, { method = "GET", headers = {}, body }: Ask = {}): Promise<Answer> {
    const all = Object.entries({ "X-Useit-Token": token, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers });
    const wanted = Object.fromEntries(all.filter((entry): entry is [string, string] => entry[1] !== undefined));
    return new Promise((resolve, reject) => {
      const sent = request({ host: "127.0.0.1", port, path, method, headers: wanted, agent: false }, (response) => {
        let text = "";
        response.setEncoding("utf8").on("data", (chunk: string) => (text += chunk)).on("end", () => {
          let json: unknown;
          try {
            json = JSON.parse(text);
          } catch {
            // a file or an empty body
          }
          resolve({ status: response.statusCode!, headers: response.headers, text, json });
        });
      });
      sent.on("error", reject);
      sent.end(body);
    });
  }

  /** Sends these bytes as they are and returns all that comes back until the server closes the connection. */
  function raw(bytes: string): Promise<string> {
    return new Promise((resolve) => {
      let text = "";
      const socket = connect(Number(port), "127.0.0.1", () => socket.write(bytes));
      socket.setEncoding("utf8").on("data", (chunk: string) => (text += chunk));
      socket.on("error", () => {});
      socket.on("close", () => resolve(text));
    });
  }

  function add(...items: Item[]): void {
    const conn = store.connect();
    try {
      store.upsert(conn, items);
    } finally {
      conn.close();
    }
  }

  function skill(name: string, body = "Check the files.", extra: Partial<Item> = {}): Item {
    const path = write(tmp, `items/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${name} reviews code\n---\n${body}\n`);
    const item = makeItem(name, `${name} reviews code`, { path, license: "MIT", ...extra });
    add(item);
    return item;
  }

  while ((await ask("/api/status")).json.indexing) await new Promise((resolve) => setTimeout(resolve, 20));
  return { tmp, app, store, server, port, token, ask, raw, add, skill };
}
