import { readInjection, readMode, writeConfig } from "../hook/state.js";
import { home } from "../paths.js";
import { ApiError } from "./errors.js";
const bad = (message) => new ApiError(400, "bad-request", message);
const MAX_QUERY = 600;
const MAX_TARGET = 1_000_000;
function oneOf(query, name, values) {
    const value = query.get(name);
    if (!value)
        return undefined;
    if (!values.includes(value))
        throw bad(`${name} must be one of: ${values.join(", ")}.`);
    return value;
}
function targetOf(value) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_TARGET) {
        throw bad(`target must be an integer from 1 to ${MAX_TARGET}.`);
    }
    return value;
}
function idOf(value) {
    if (typeof value !== "string" || !value)
        throw bad("id must be a non-empty string.");
    return value;
}
const config = () => ({ mode: readMode(), injection: readInjection() });
function changeConfig(body) {
    const allowed = { mode: ["enforce", "suggest", "off"], injection: ["warn", "off"] };
    for (const [name, value] of Object.entries(body)) {
        if (!Object.hasOwn(allowed, name))
            throw bad(`Unknown setting ${JSON.stringify(name)}.`);
        if (!allowed[name].includes(value))
            throw bad(`${name} must be one of: ${allowed[name].join(", ")}.`);
    }
    try {
        if (Object.keys(body).length > 0)
            writeConfig(body);
    }
    catch (error) {
        const code = error.code;
        throw new ApiError(500, "config-failed", code ? `config.json cannot be written (${code}).` : "config.json is damaged, so it was not changed.");
    }
    return config();
}
function items({ catalog }, { query }) {
    const page = query.get("page") || "1";
    if (!/^[1-9]\d{0,5}$/.test(page))
        throw bad("page must be an integer from 1.");
    const filter = {
        category: query.get("category") || undefined,
        kind: oneOf(query, "kind", ["skill", "agent"]),
        origin: oneOf(query, "origin", ["installed", "bundled", "downloaded"]),
        risk: oneOf(query, "risk", ["safe", "warn"]),
    };
    return catalog.call("items", { q: (query.get("q") ?? "").trim().slice(0, MAX_QUERY), page: Number(page), filter });
}
export const ROUTES = new Map([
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
