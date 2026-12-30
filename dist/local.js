import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { syncCategories } from "./categories/sync.js";
import { indexDownloaded } from "./download/catalog.js";
import { parseMarkdown } from "./packages/frontmatter/index.js";
import { readItem } from "./parse.js";
import { bundledDir } from "./paths.js";
import { prune, upsert } from "./store/index.js";
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
// An empty list or object counts as "not enabled".
const truthy = (value) => typeof value === "object" && value !== null ? Object.keys(value).length > 0 : Boolean(value);
function readJson(path) {
    try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path)));
    }
    catch {
        return undefined;
    }
}
const claudeDir = () => process.env["CLAUDE_CONFIG_DIR"] || join(homedir(), ".claude");
const opencodeDir = () => join(process.env["XDG_CONFIG_HOME"] || join(homedir(), ".config"), "opencode");
// Path order decides which of two items with one id wins: compare part by part, ignoring case on Windows.
function byPath(a, b) {
    const parts = (path) => (process.platform === "win32" ? path.toLowerCase() : path).split(sep);
    const left = parts(a);
    const right = parts(b);
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i])
            return left[i] < right[i] ? -1 : 1;
    }
    return left.length - right.length;
}
function entries(folder) {
    try {
        return readdirSync(folder, { withFileTypes: true });
    }
    catch {
        return [];
    }
}
// The pattern is a file name, or "*" followed by a suffix.
function matches(name, pattern) {
    const fold = (text) => (process.platform === "win32" ? text.toLowerCase() : text);
    return pattern.startsWith("*") ? fold(name).endsWith(fold(pattern.slice(1))) : fold(name) === fold(pattern);
}
const children = (folder) => entries(folder).map((e) => join(folder, e.name)).sort(byPath);
const glob = (folder, pattern) => children(folder).filter((path) => matches(basename(path), pattern));
function isFile(path) {
    try {
        return statSync(path).isFile();
    }
    catch {
        return false;
    }
}
function walk(folder, pattern, above = new Set()) {
    let real;
    try {
        real = realpathSync.native(folder);
    }
    catch {
        return [];
    }
    if (above.has(real))
        return [];
    above.add(real);
    const found = [];
    for (const entry of entries(folder)) {
        const path = join(folder, entry.name);
        if (matches(entry.name, pattern))
            found.push(path);
        // Windows junctions, which skill installers create, look like links here and must be entered.
        if (entry.isDirectory() || (process.platform === "win32" && entry.isSymbolicLink())) {
            found.push(...walk(path, pattern, above));
        }
    }
    above.delete(real);
    return found.sort(byPath);
}
function skillFiles(folder) {
    const own = join(folder, "SKILL.md");
    if (isFile(own))
        return [own];
    return children(folder).map((child) => join(child, "SKILL.md")).filter((path) => existsSync(path));
}
/** Active plugin folders. The cache keeps old versions; installed_plugins.json names the current one. */
function* pluginRoots(claude) {
    const enabled = new Map();
    for (const name of ["settings.json", "settings.local.json"]) {
        const settings = readJson(join(claude, name));
        if (isObject(settings) && isObject(settings["enabledPlugins"])) {
            for (const [key, value] of Object.entries(settings["enabledPlugins"]))
                enabled.set(key, value);
        }
    }
    const installed = readJson(join(claude, "plugins", "installed_plugins.json"));
    const plugins = isObject(installed) ? installed["plugins"] : undefined;
    for (const [key, list] of Object.entries(isObject(plugins) ? plugins : {})) {
        for (const entry of Array.isArray(list) ? list : [list]) {
            // Project-scoped installs work only inside that project, so they are left out.
            if (truthy(enabled.get(key)) &&
                isObject(entry) &&
                (!Object.hasOwn(entry, "scope") || entry["scope"] === "user") &&
                typeof entry["installPath"] === "string") {
                yield [key.split("@", 1)[0], resolve(entry["installPath"])];
            }
        }
    }
    // Plugins synced from claude.ai are not listed in installed_plugins.json.
    const roots = children(join(claude, "plugins", "synced")).flatMap(children);
    for (const root of roots.sort(byPath)) {
        if (existsSync(join(root, ".claude-plugin", "plugin.json")))
            yield [basename(root), root];
    }
}
function* pluginFiles(root, manifest) {
    const paths = (key) => {
        const value = manifest[key];
        const extra = (Array.isArray(value) ? value : [value]).filter((x) => typeof x === "string" && x !== "");
        return [join(root, key), ...extra.map((x) => resolve(root, x))];
    };
    for (const folder of paths("skills")) {
        for (const path of skillFiles(folder))
            yield ["skill", path];
    }
    for (const path of paths("agents")) {
        for (const file of extname(path) === ".md" ? [path] : glob(path, "*.md"))
            yield ["agent", file];
    }
}
function modelCanCall(path) {
    const flag = parseMarkdown(readFileSync(path, "utf8")).meta["disable-model-invocation"];
    return typeof flag !== "string" || flag.toLowerCase() !== "true";
}
/** Fill the catalog. Each step fails on its own, so one bad file cannot empty the rest. */
export function indexAll(conn) {
    const downloaded = (db) => {
        if (!db.prepare("SELECT 1 FROM items WHERE origin = 'downloaded' LIMIT 1").get())
            indexDownloaded(db);
    };
    for (const step of [indexLocal, indexBundled, downloaded, syncCategories]) {
        try {
            step(conn);
        }
        catch (error) {
            console.error(error);
        }
    }
}
export function indexLocal(conn) {
    const claude = claudeDir();
    const opencode = opencodeDir();
    const found = new Map();
    const add = (kind, path, prefix = "") => {
        const item = readItem(path, kind, "installed");
        if (item === undefined || (kind === "skill" && !modelCanCall(item.path)))
            return;
        if (item.name === "useit")
            return; // the router would recommend itself for every task
        item.name = prefix + item.name;
        item.id = `installed/${item.name}`;
        const other = found.get(item.id);
        if (other && other.kind !== kind)
            item.id += `@${kind}`;
        if (!found.has(item.id))
            found.set(item.id, item);
    };
    for (const path of skillFiles(join(claude, "skills")))
        add("skill", path);
    for (const path of walk(join(claude, "agents"), "*.md"))
        add("agent", path);
    for (const [name, root] of pluginRoots(claude)) {
        const json = readJson(join(root, ".claude-plugin", "plugin.json"));
        const manifest = isObject(json) ? json : {};
        const own = manifest["name"];
        const prefix = `${typeof own === "string" && own ? own : name}:`;
        for (const [kind, path] of pluginFiles(root, manifest))
            add(kind, path, prefix);
    }
    for (const path of walk(join(opencode, "skills"), "SKILL.md"))
        add("skill", path);
    for (const path of glob(join(opencode, "skills"), "*.md"))
        add("skill", path);
    for (const path of glob(join(opencode, "agents"), "*.md"))
        add("agent", path);
    upsert(conn, found.values());
    prune(conn, "installed", found.keys());
    return found.size;
}
function bundledItem(base, entry) {
    if (!isObject(entry) || typeof entry["path"] !== "string")
        return undefined;
    const { id, kind, name, description, repo = "", license = "", risk = "safe", installs = 0 } = entry;
    if (typeof id !== "string" || (kind !== "skill" && kind !== "agent") || typeof name !== "string" ||
        typeof description !== "string" || typeof repo !== "string" || typeof license !== "string" ||
        (risk !== "safe" && risk !== "warn" && risk !== "blocked") || !Number.isInteger(installs)) {
        return undefined;
    }
    let path;
    try {
        path = realpathSync.native(resolve(base, entry["path"]));
    }
    catch {
        return undefined;
    }
    const inside = relative(base, path);
    if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) || !isFile(path))
        return undefined;
    return {
        id, kind, name, description, origin: "bundled", path, repo, license,
        risk: risk, installs: installs,
    };
}
export function indexBundled(conn) {
    const folder = bundledDir();
    const list = readJson(join(folder, "index.json"));
    if (!Array.isArray(list))
        return 0;
    const base = realpathSync.native(folder);
    const items = list.flatMap((entry) => bundledItem(base, entry) ?? []);
    upsert(conn, items);
    prune(conn, "bundled", items.map((item) => item.id));
    return items.length;
}
