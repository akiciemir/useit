import { readInjection, readMode, writeConfig } from "../hook/state.ts";
import { home } from "../paths.ts";
import type { Catalog } from "./calls.ts";
import type { Downloads } from "./downloads.ts";
import { ApiError } from "./errors.ts";

export interface Context {
  version: string;
  catalog: Catalog;
  downloads: Downloads;
  isIndexing: () => boolean;
}

export interface Call {
  query: URLSearchParams;
  body: Record<string, unknown>;
}

export type Method = "GET" | "PUT" | "POST";
type Handler = (context: Context, call: Call) => unknown;

const bad = (message: string): ApiError => new ApiError(400, "bad-request", message);
const MAX_QUERY = 600;
const MAX_TARGET = 1_000_000;

function oneOf<const T extends string>(query: URLSearchParams, name: string, values: readonly T[]): T | undefined {
  const value = query.get(name);
  if (!value) return undefined;
  if (!(values as readonly string[]).includes(value)) throw bad(`${name} must be one of: ${values.join(", ")}.`);
  return value as T;
}

function targetOf(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_TARGET) {
    throw bad(`target must be an integer from 1 to ${MAX_TARGET}.`);
  }
  return value as number;
}

function idOf(value: unknown): string {
  if (typeof value !== "string" || !value) throw bad("id must be a non-empty string.");
  return value;
}

const config = () => ({ mode: readMode(), injection: readInjection() });

function changeConfig(body: Record<string, unknown>) {
  const allowed: Record<string, unknown[]> = { mode: ["enforce", "suggest", "off"], injection: ["warn", "off"] };
  for (const [name, value] of Object.entries(body)) {
    if (!Object.hasOwn(allowed, name)) throw bad(`Unknown setting ${JSON.stringify(name)}.`);
    if (!allowed[name]!.includes(value)) throw bad(`${name} must be one of: ${allowed[name]!.join(", ")}.`);
  }
  try {
    if (Object.keys(body).length > 0) writeConfig(body);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new ApiError(500, "config-failed", code ? `config.json cannot be written (${code}).` : "config.json is damaged, so it was not changed.");
  }
  return config();
}

function items({ catalog }: Context, { query }: Call) {
  const page = query.get("page") || "1";
  if (!/^[1-9]\d{0,5}$/.test(page)) throw bad("page must be an integer from 1.");
  const filter = {
    category: query.get("category") || undefined,
    kind: oneOf(query, "kind", ["skill", "agent"]),
    origin: oneOf(query, "origin", ["installed", "bundled", "downloaded"]),
    risk: oneOf(query, "risk", ["safe", "warn"]),
  };
  return catalog.call("items", { q: (query.get("q") ?? "").trim().slice(0, MAX_QUERY), page: Number(page), filter });
}

export const ROUTES = new Map<string, Partial<Record<Method, Handler>>>([
  ["/api/status", {
    GET: async ({ version, catalog, downloads, isIndexing }) => ({
      version, home: home(), ...(await catalog.call("status", undefined)),
      downloadRunning: downloads.isRunning(), indexing: isIndexing(),
    }),
  }],
  ["/api/categories", { GET: ({ catalog }) => catalog.call("categories", undefined) }],
  ["/api/items", { GET: items }],
  ["/api/item", { GET: ({ catalog }, { query }) => catalog.call("item", { id: idOf(query.get("id")) }) }],
  ["/api/config", { GET: config, PUT: (_, { body }) => changeConfig(body) }],
  ["/api/enable", {
    POST: ({ catalog }, { body }) => catalog.call("enable", { id: idOf(body["id"]), confirm: body["confirm"] === true }),
  }],
  ["/api/download/plan", { GET: ({ downloads }, { query }) => downloads.plan(targetOf(Number(query.get("target") || 10_000))) }],
  ["/api/download", {
    GET: ({ downloads }) => downloads.state,
    POST: ({ downloads }, { body }) => downloads.start(targetOf(body["target"])),
  }],
  ["/api/download/stop", { POST: ({ downloads }) => downloads.stop() }],
]);

/** Answers that only say that the work has begun. */
export const ACCEPTED = new Set(["/api/download", "/api/download/stop"]);
