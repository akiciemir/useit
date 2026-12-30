// MCP server over stdio: one JSON-RPC message per line.

export const MODERN = "2026-07-28";
export const LEGACY: readonly string[] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const META = "io.modelcontextprotocol/";

export interface ToolResult {
  text: string;
  isError: boolean;
}

export interface ServerOptions {
  serverInfo: { name: string; version: string };
  instructions: string;
  tools: readonly { name: string; [key: string]: unknown }[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
}

type Obj = Record<string, unknown>;

class RpcError extends Error {
  code: number;
  data: Obj | undefined;
  constructor(code: number, message: string, data?: Obj) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

const isObject = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);

const failure = (id: unknown, code: number, message: string, data?: Obj) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message, ...(data ? { data } : {}) },
});

// Error texts spell values as Python does: clients of the first version saw them that way.
export function pyRepr(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (Array.isArray(value)) return `[${value.map(pyRepr).join(", ")}]`;
  if (isObject(value)) return `{${Object.entries(value).map(([k, v]) => `${pyRepr(k)}: ${pyRepr(v)}`).join(", ")}}`;
  if (typeof value !== "string") return String(value);
  const quote = value.includes("'") && !value.includes('"') ? '"' : "'";
  const body = value.replace(/[\\'"\p{C}\p{Z}]/gu, (c) => {
    if (c === "\\" || c === quote) return "\\" + c;
    if (c === "'" || c === '"' || c === " ") return c;
    if (c === "\n") return "\\n";
    if (c === "\r") return "\\r";
    if (c === "\t") return "\\t";
    const code = c.codePointAt(0) ?? 0;
    const [prefix, width] = code < 0x100 ? ["\\x", 2] as const : code < 0x10000 ? ["\\u", 4] as const : ["\\U", 8] as const;
    return prefix + code.toString(16).padStart(width, "0");
  });
  return quote + body + quote;
}

async function callTool(options: ServerOptions, params: Obj): Promise<Obj> {
  const { name, arguments: args } = params;
  if (typeof name !== "string" || !options.tools.some((tool) => tool.name === name)) {
    throw new RpcError(-32602, `Unknown tool: ${typeof name === "string" ? name : pyRepr(name)}`);
  }
  if (args !== undefined && args !== null && !isObject(args)) throw new RpcError(-32602, "arguments must be an object");
  const { text, isError } = await options.callTool(name, args ?? {});
  return { content: [{ type: "text", text }], isError };
}

async function dispatch(options: ServerOptions, method: string, params: Obj): Promise<Obj> {
  const capabilities = { tools: {} };
  const { instructions, serverInfo } = options;
  if (method === "initialize") {
    const wanted = params.protocolVersion;
    const protocolVersion = typeof wanted === "string" && LEGACY.includes(wanted) ? wanted : LEGACY[0];
    return { protocolVersion, capabilities, serverInfo, instructions };
  }
  const meta = isObject(params._meta) ? params._meta : {};
  const version = meta[META + "protocolVersion"] ?? null;
  if (version === null && method === "server/discover") {
    throw new RpcError(-32602, `Missing _meta field ${META}protocolVersion`);
  }
  if (version !== null && version !== MODERN) {
    throw new RpcError(-32022, "Unsupported protocol version", { supported: [MODERN, ...LEGACY], requested: version });
  }
  if (version !== null && !isObject(meta[META + "clientCapabilities"])) {
    throw new RpcError(-32602, `Missing _meta field ${META}clientCapabilities`);
  }
  let cache: Obj = { ttlMs: 3_600_000, cacheScope: "public" };
  let result: Obj;
  if (method === "ping") {
    [result, cache] = [{}, {}];
  } else if (method === "tools/list") {
    result = { tools: options.tools };
  } else if (method === "tools/call") {
    [result, cache] = [await callTool(options, params), {}];
  } else if (method === "server/discover") {
    result = { supportedVersions: [MODERN, ...LEGACY], capabilities, instructions };
  } else {
    throw new RpcError(-32601, `Method not found: ${method}`);
  }
  if (version === null) return result;
  return { resultType: "complete", ...result, ...cache, _meta: { [META + "serverInfo"]: serverInfo } };
}

async function handle(options: ServerOptions, message: unknown, depth = 0): Promise<unknown> {
  // A stack overflow inside async recursion prints noise that no catch sees.
  if (depth > 100) throw new RangeError("nested too deep");
  if (Array.isArray(message) && message.length) {
    // Batches exist only in protocol 2025-03-26.
    const replies: unknown[] = [];
    for (const one of message) {
      const reply = await handle(options, one, depth + 1);
      if (reply !== undefined) replies.push(reply);
    }
    return replies.length ? replies : undefined;
  }
  if (!isObject(message) || typeof message.method !== "string") {
    if (isObject(message) && ("result" in message || "error" in message)) return undefined;
    return failure(null, -32600, "Invalid request");
  }
  if (!Object.hasOwn(message, "id")) return undefined;
  const { id, method } = message;
  const params = Object.hasOwn(message, "params") ? message.params : {};
  try {
    if (!isObject(params)) throw new RpcError(-32602, "params must be an object");
    return { jsonrpc: "2.0", id, result: await dispatch(options, method as string, params) };
  } catch (error) {
    if (error instanceof RpcError) return failure(id, error.code, error.message, error.data);
    console.error(error);
    return failure(id, -32603, "Internal error");
  }
}

// Splits on the newline byte, so a character cut between chunks is whole again before decoding.
async function* lines(input: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  let parts: Buffer[] = [];
  for await (const chunk of input) {
    let start = 0;
    for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
      parts.push(chunk.subarray(start, end));
      yield Buffer.concat(parts);
      parts = [];
      start = end + 1;
    }
    if (start < chunk.length) parts.push(chunk.subarray(start));
  }
  if (parts.length) yield Buffer.concat(parts);
}

const BLANK = new Set([9, 10, 11, 12, 13, 32]);

// Answers until stdin closes or the client stops reading.
export async function serveStdio(options: ServerOptions): Promise<void> {
  const write = process.stdout.write.bind(process.stdout);
  // A stray print must not reach the protocol stream.
  process.stdout.write = process.stderr.write.bind(process.stderr);
  let gone = false;
  process.stdout.on("error", () => {
    gone = true;
    process.stdin.destroy();
  });
  process.stderr.on("error", () => {});
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  try {
    for await (const line of lines(process.stdin)) {
      if (line.every((byte) => BLANK.has(byte))) continue;
      let text: string | undefined;
      try {
        const reply = await handle(options, JSON.parse(decoder.decode(line)));
        if (reply !== undefined) text = JSON.stringify(reply);
      } catch {
        // Bad UTF-8, bad JSON, or nesting too deep to walk.
        text = JSON.stringify(failure(null, -32700, "Parse error"));
      }
      // ASCII only, so a client with another default encoding still reads it.
      const ascii = text?.replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
      if (ascii !== undefined && !gone) write(ascii + "\n");
    }
  } catch (error) {
    if (!gone) console.error(error);
  }
}
