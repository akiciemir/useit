import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { SERVER_INFO, startIndexing } from "../server.ts";
import { Catalog } from "./calls.ts";
import { Downloads } from "./downloads.ts";
import { ApiError } from "./errors.ts";
import { FOLDERS, type Folders, sendFile } from "./files.ts";
import { checkCaller, checkHost, HEADERS, readBody, send, sendError, sendJson } from "./http.ts";
import { ACCEPTED, type Context, type Method, ROUTES } from "./routes.ts";

const DEFAULT_PORT = 4870;
const OPEN_MS = 60_000;

export interface Options {
  /** Without it: the default port, or a free one when that is taken. */
  port?: number | undefined;
  folders?: Folders;
  /** How long a request may take to arrive. */
  requestMs?: number;
  /** How long an answer may wait for the catalog. */
  catalogMs?: number;
}

export interface WebServer {
  /** With the token. */
  url: string;
  /**
   * Leads to `url` once. Other users of the machine can see the arguments of a process, so the browser gets this one.
   * On Linux and macOS such a user can still be faster than the browser, which then gets a 404. `--no-open` avoids that.
   */
  openUrl: string;
  close(): Promise<void>;
}

const RAW: Record<string, string> = { HPE_HEADER_OVERFLOW: "431 Request Header Fields Too Large", ERR_HTTP_REQUEST_TIMEOUT: "408 Request Timeout" };

function listen(server: ReturnType<typeof createServer>, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}

export async function start({ port, folders = FOLDERS, requestMs = 10_000, catalogMs = 30_000 }: Options = {}): Promise<WebServer> {
  const token = randomBytes(32).toString("base64url");
  let ticket = `/open/${randomBytes(16).toString("hex")}`;
  let hosts: string[] = [];
  let indexing = true;
  const context: Context = {
    version: SERVER_INFO.version, catalog: new Catalog(catalogMs), downloads: new Downloads(), isIndexing: () => indexing,
  };

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    checkHost(request, hosts);
    const [path = "", ...rest] = request.url!.split("?");
    const method = request.method === "HEAD" ? "GET" : request.method;
    if (path.startsWith("/api/")) {
      checkCaller(request, hosts, token);
      const route = ROUTES.get(path);
      if (!route) throw new ApiError(404, "not-found", "There is no such address.");
      const handler = Object.hasOwn(route, method!) ? route[method as Method] : undefined;
      if (!handler) throw new ApiError(405, "method", "This address does not support the method.", { allow: Object.keys(route).join(", ") });
      const body = method === "GET" ? {} : await readBody(request);
      const data = await handler(context, { query: new URLSearchParams(rest.join("?")), body });
      return sendJson(response, method === "POST" && ACCEPTED.has(path) ? 202 : 200, data);
    }
    if (method !== "GET") throw new ApiError(405, "method", "This address does not support the method.", { allow: "GET" });
    if (path === ticket && request.method === "GET") {
      ticket = "";
      return send(response, 302, "text/plain", "", { Location: `/#token=${token}` });
    }
    if (!sendFile(response, folders, path)) throw new ApiError(404, "not-found", "There is no such address.");
  }

  const server = createServer(
    { requestTimeout: requestMs, headersTimeout: requestMs, connectionsCheckingInterval: Math.min(1000, requestMs) },
    (request, response) => void answer(request, response).catch((error: unknown) => sendError(request, response, error)),
  );
  // Node answers what it cannot parse by itself, without our headers.
  server.on("clientError", (error: NodeJS.ErrnoException, socket) => {
    if (error.code === "ECONNRESET" || !socket.writable) return void socket.destroy();
    const lines = Object.entries({ ...HEADERS, "Content-Length": 0, Connection: "close" }).map(([name, value]) => `${name}: ${value}`);
    socket.end(`HTTP/1.1 ${RAW[error.code ?? ""] ?? "400 Bad Request"}\r\n${lines.join("\r\n")}\r\n\r\n`, () => socket.destroy());
  });

  let bound: number;
  try {
    bound = await listen(server, port ?? DEFAULT_PORT);
  } catch (error) {
    // Windows also reserves ranges of ports, which gives EACCES.
    if (port !== undefined || !["EADDRINUSE", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    bound = await listen(server, 0);
  }
  // A browser leaves out port 80, as URL does.
  hosts = ["127.0.0.1", "localhost"].map((name) => new URL(`http://${name}:${bound}`).host);
  void startIndexing().then(() => (indexing = false));
  setTimeout(() => (ticket = ""), OPEN_MS).unref();

  return {
    url: `http://${hosts[0]}/#token=${token}`,
    openUrl: `http://${hosts[0]}${ticket}`,
    async close() {
      server.close();
      await context.downloads.close();
      await context.catalog.close();
      server.closeAllConnections();
    },
  };
}
