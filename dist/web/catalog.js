import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, relative, sep } from "node:path";
import { countCategories, findGroup, readGroups, topicsOf } from "../categories/index.js";
import { REPO } from "../download/settings.js";
import { copy, EnableError, prepare, present, targetOf } from "../enable.js";
import { listFiles } from "../safety/files.js";
import { bodyOf, examine, readData } from "../server/load.js";
import { get, list, search, stats } from "../store/index.js";
import { ApiError } from "./errors.js";
export const PAGE_SIZE = 50;
const MAX_RESULTS = 100;
const ENABLE_STATUS = {
    "not-found": 404, missing: 404, blocked: 403, installed: 409, exists: 409, "copy-failed": 500,
};
/** The warnings that the page got last for each item: a yes counts for these and for no others. */
const shown = new Map();
const topics = (conn, id) => topicsOf(conn, id).split(", ").filter(Boolean);
function items(conn, { q, page, filter }) {
    const { kind, category, origin, risk } = filter;
    if (category !== undefined)
        findGroup(category);
    const start = (page - 1) * PAGE_SIZE;
    let total;
    let found;
    if (q) {
        const all = search(conn, q, MAX_RESULTS, kind, category, { origin, risk });
        total = all.length;
        found = all.slice(start, start + PAGE_SIZE).map(([item]) => item);
    }
    else {
        ({ total, items: found } = list(conn, filter, PAGE_SIZE, start));
    }
    return { total, page, pageSize: PAGE_SIZE, items: found.map(({ path, ...item }) => ({ ...item, topics: topics(conn, item.id) })) };
}
function filesOf(item, path) {
    if (item.kind === "agent")
        return [{ path: basename(path), bytes: lstatSync(path).size }];
    const root = dirname(path);
    return listFiles(root).files.map((file) => ({ path: relative(root, file).replaceAll(sep, "/"), bytes: lstatSync(file).size }))
        .sort((a, b) => (a.path < b.path ? -1 : 1));
}
function item(conn, { id }) {
    const found = get(conn, id);
    if (!found)
        throw new ApiError(404, "not-found", `No catalog item has the id ${JSON.stringify(id)}.`);
    const isInstalled = found.origin === "installed";
    let path = found.path;
    let data;
    try {
        // An installed item can be a link that the user made.
        if (isInstalled)
            path = realpathSync.native(path);
        data = readData(path);
    }
    catch (error) {
        throw new ApiError(404, "missing", `The file of this item cannot be read (${error.code ?? "unknown error"}).`);
    }
    const { risk, reasons, changed } = examine({ ...found, path }, data);
    if (risk === "blocked")
        throw new ApiError(403, "blocked", `The safety scan blocks this item: ${reasons.join("; ")}`);
    shown.set(id, reasons);
    const { text, removed } = bodyOf(data);
    const target = isInstalled ? found.path : targetOf(found);
    return {
        item: { ...found, risk: found.risk === "warn" ? "warn" : risk, topics: topics(conn, id) },
        text,
        files: filesOf(found, path),
        source: REPO.test(found.repo) ? `https://github.com/${found.repo}` : "",
        warnings: removed ? [...reasons, `${removed} invisible characters were removed from the text`] : reasons,
        changed: !isInstalled && Boolean(changed?.length),
        enabled: { target, exists: isInstalled || present(target) },
    };
}
function enable(conn, { id, confirm }) {
    try {
        const candidate = prepare(conn, id);
        const { risk, reasons } = candidate.report;
        if (risk === "warn" && !(confirm && reasons.every((reason) => shown.get(id)?.includes(reason)))) {
            shown.set(id, reasons);
            throw new ApiError(409, "needs-confirmation", "The safety scan warns about this item.", { warnings: reasons });
        }
        copy(candidate);
        return { target: candidate.target };
    }
    catch (error) {
        if (error instanceof EnableError)
            throw new ApiError(ENABLE_STATUS[error.code], error.code, error.message);
        throw error;
    }
}
function categories(conn) {
    const counts = countCategories(conn);
    const count = (entry) => ({ ...entry, count: counts.get(entry.id) ?? 0 });
    return { groups: readGroups().map((group) => ({ ...count(group), topics: group.topics.map(count) })) };
}
function status(conn) {
    const { total, by_origin, by_kind, by_risk } = stats(conn);
    return { total, byOrigin: by_origin, byKind: by_kind, byRisk: by_risk };
}
export const calls = { status, categories, items, item, enable };
