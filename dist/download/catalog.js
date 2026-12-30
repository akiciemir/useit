import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { downloadsDir } from "../paths.js";
import { prune, upsert } from "../store/index.js";
export const MANIFEST = "_manifest.json";
function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isItem(value) {
    return isObject(value) &&
        ["id", "name", "description", "path", "repo", "license"].every((key) => typeof value[key] === "string") &&
        (value["kind"] === "skill" || value["kind"] === "agent") && value["origin"] === "downloaded" &&
        (value["risk"] === "safe" || value["risk"] === "warn") && Number.isInteger(value["installs"]);
}
/** The manifest useit wrote for this folder, undefined for a folder of someone else. */
export function readManifest(folder) {
    let data;
    try {
        data = JSON.parse(readFileSync(join(folder, MANIFEST), "utf8"));
    }
    catch {
        return undefined;
    }
    if (!isObject(data) || typeof data["repo"] !== "string" || typeof data["complete"] !== "boolean" ||
        !Array.isArray(data["bundled"] ?? []) || !isObject(data["files"]) || !Array.isArray(data["hashes"]) || !Array.isArray(data["items"]) ||
        !data["items"].every(isItem)) {
        return undefined;
    }
    return data;
}
function isFile(path) {
    try {
        return statSync(path).isFile();
    }
    catch {
        return false;
    }
}
/** Every manifest on disk, with only the items whose file still exists. */
export function manifests() {
    const root = downloadsDir();
    let names;
    try {
        names = readdirSync(root);
    }
    catch (error) {
        if (error.code === "ENOENT")
            return [];
        throw error;
    }
    const found = [];
    for (const name of names.sort()) {
        const manifest = name.startsWith(".") ? undefined : readManifest(join(root, name));
        if (!manifest)
            continue;
        manifest.items = manifest.items.filter((item) => isFile(join(root, item.path)));
        found.push(manifest);
    }
    return found;
}
export function installed() {
    return manifests().reduce((sum, manifest) => sum + manifest.items.length, 0);
}
export function indexDownloaded(conn) {
    const root = downloadsDir();
    const items = manifests().flatMap((m) => m.items.map((item) => ({ ...item, path: resolve(root, item.path) })));
    if (items.length > 0)
        upsert(conn, items);
    prune(conn, "downloaded", items.map((item) => item.id));
    return items.length;
}
