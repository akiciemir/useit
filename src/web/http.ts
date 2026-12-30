import { hash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ApiError } from "./errors.ts";

const MAX_BODY = 64 * 1024;

export const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** Equal length and constant time, whatever the caller sent. */
const digest = (text: string): Buffer => hash("sha256", text, "buffer");

/** A foreign name that resolves to this machine still arrives with that name in the Host header (DNS rebinding). */
export function checkHost(request: IncomingMessage, hosts: string[]): void {
  if (!hosts.includes(request.headers.host ?? "")) throw new ApiError(403, "bad-host", "This server answers only on its own address.");
}

export function checkCaller(request: IncomingMessage, hosts: string[], token: string): void {
  const { origin } = request.headers;
  if (origin !== undefined && !hosts.some((host) => origin === `http://${host}`)) {
    throw new ApiError(403, "bad-origin", "Requests from other sites are refused.");
  }
  if (!timingSafeEqual(digest(String(request.headers["x-useit-token"] ?? "")), digest(token))) {
    throw new ApiError(401, "bad-token", "The token is missing or wrong. Open the address that `useit web` printed.");
  }
}

/** The JSON object in the body. An empty body is an empty object. */
export async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const type = (request.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") throw new ApiError(415, "media-type", "The body must be application/json.");
  const tooLarge = new ApiError(413, "too-large", "The body is larger than 64 KB.");
  if (Number(request.headers["content-length"] ?? 0) > MAX_BODY) throw tooLarge;
  const chunks: Buffer[] = [];
  let size = 0;
  // Leaving the loop would otherwise close the connection before the answer is sent.
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooLarge;
    chunks.push(chunk);
  }
  if (size === 0) return {};
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(400, "bad-json", "The body is not valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new ApiError(400, "bad-json", "The body must be a JSON object.");
  return body as Record<string, unknown>;
}

export function send(response: ServerResponse, status: number, type: string, body: string | Buffer, headers: Record<string, string> = {}): void {
  response.writeHead(status, { ...HEADERS, ...headers, "Content-Type": type, "Content-Length": Buffer.byteLength(body) }).end(body);
}

export const sendJson = (response: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}): void =>
  send(response, status, "application/json; charset=utf-8", JSON.stringify(data), headers);

export function sendError(request: IncomingMessage, response: ServerResponse, error: unknown): void {
  // The client is gone, or its time for the body ran out and it already has an answer.
  if (response.headersSent || request.socket.destroyed) return;
  let known = error;
  if (!(known instanceof ApiError)) {
    console.error(error);
    known = new ApiError(500, "internal", `useit failed (${(error as NodeJS.ErrnoException).code ?? (error as Error).name}).`);
  }
  const { status, code, message, extra } = known as ApiError;
  // The rest of a refused body is not read, so the connection cannot be used again.
  const headers: Record<string, string> = request.complete ? {} : { Connection: "close" };
  if (typeof extra["allow"] === "string") headers["Allow"] = extra["allow"];
  sendJson(response, status, { error: { code, message }, ...extra }, headers);
}
