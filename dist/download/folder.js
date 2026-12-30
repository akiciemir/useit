import { hash } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync, } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { downloadsDir } from "../paths.js";
import { MANIFEST, readManifest } from "./catalog.js";
import { DownloadError, REPLACED, SCRATCH } from "./settings.js";
const PART = "_manifest.part";
const TOOL_FILES = new Set(["__pycache__", ".DS_Store", "Thumbs.db", "desktop.ini"]);
export function exists(path) {
    return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}
export const fileHash = (path) => hash("sha256", readFileSync(path), "hex").slice(0, 16);
/** Path and content hash of every file. A link gets a hash no file can have: useit never makes one. */
export function hashFiles(folder) {
    const found = new Map();
    const visit = (inner) => {
        for (const entry of readdirSync(join(folder, inner), { withFileTypes: true })) {
            const path = inner + entry.name;
            if (path === MANIFEST || TOOL_FILES.has(entry.name))
                continue;
            if (entry.isDirectory())
                visit(path + "/");
            else
                found.set(path, entry.isFile() ? fileHash(join(folder, path)) : "link");
        }
    };
    visit("");
    return found;
}
/** One hash over everything an item consists of: the folder of a skill, the file of an agent. */
export function fingerprint(path, kind) {
    const files = kind === "skill" ? [...hashFiles(dirname(path))] : [[basename(path), fileHash(path)]];
    return hash("sha256", JSON.stringify(files.sort(([a = ""], [b = ""]) => (a < b ? -1 : 1))), "hex").slice(0, 16);
}
/** True when the folder is missing, unfinished, or holds only unchanged files from a download of this repo. */
export function replaceable(folder, repo) {
    const stat = lstatSync(folder, { throwIfNoEntry: false });
    if (!stat)
        return true;
    if (!stat.isDirectory())
        return false;
    const manifest = readManifest(folder);
    if (!manifest)
        return readdirSync(folder).every((name) => name === PART);
    if (manifest.repo.toLowerCase() !== repo.toLowerCase())
        return false;
    const files = new Map(Object.entries(manifest.files));
    return [...hashFiles(folder)].every(([path, found]) => files.get(path) === found);
}
export function notOurs(folder) {
    return new DownloadError(`${folder} has files that useit did not write, so it is left alone`);
}
/** Put the finished folder in place. Whatever fails, the old one stays or comes back. */
export function swap(build, target, repo) {
    const old = join(dirname(target), REPLACED + basename(target));
    if (exists(target))
        rename(target, old);
    try {
        // Checked after the move, so a file added while the repo was fetched is seen too.
        if (!replaceable(old, repo))
            throw notOurs(target);
        rename(build, target);
    }
    catch (error) {
        if (exists(old))
            rename(old, target);
        throw error;
    }
    remove(old);
}
function rename(source, target) {
    // Virus scanners hold new files open for a moment, which blocks a rename on Windows.
    for (const pause of [100, 300, 1000, 0]) {
        // Some systems replace an existing target without a word.
        if (exists(target))
            throw new DownloadError(`${target} is in the way`);
        try {
            return renameSync(source, target);
        }
        catch (error) {
            if (!pause || !["EPERM", "EACCES", "EBUSY"].includes(error.code ?? ""))
                throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, pause);
        }
    }
}
/** Clean up after a killed run. A folder that was moved aside but not yet replaced goes back. */
export function recover() {
    const root = downloadsDir();
    for (const name of readdirSync(root)) {
        const path = join(root, name);
        if (name.startsWith(SCRATCH))
            remove(path);
        if (!name.startsWith(REPLACED))
            continue;
        const target = join(root, name.slice(REPLACED.length));
        if (!exists(target))
            rename(path, target);
        else if (replaceable(path, readManifest(path)?.repo ?? ""))
            remove(path);
    }
}
export function writeManifest(folder, data) {
    const root = downloadsDir();
    mkdirSync(folder, { recursive: true });
    const { repo, commit, complete, error, hashes, bundled } = data;
    const items = data.items.map((item) => ({ ...item, path: relative(root, item.path).split(sep).join("/") }));
    const files = Object.fromEntries(hashFiles(folder));
    const part = join(folder, PART);
    writeFileSync(part, JSON.stringify({ repo, commit, complete, error, hashes, bundled, files, items }, null, 1));
    renameSync(part, join(folder, MANIFEST));
}
/** Delete without following links. What cannot be deleted stays for recover() in the next run. */
export function remove(path) {
    try {
        const stat = lstatSync(path);
        if (stat.isDirectory()) {
            // The manifest goes last: with it, recover() still knows a half deleted folder.
            const names = readdirSync(path).sort((a, b) => Number(a === MANIFEST) - Number(b === MANIFEST));
            for (const name of names)
                remove(join(path, name));
            rmdirSync(path);
        }
        else {
            // Git marks pack files read-only, which stops the deletion on Windows.
            if (stat.isFile())
                chmodSync(path, 0o600);
            unlinkSync(path);
        }
    }
    catch {
        // The caller has nothing better to do than go on.
    }
}
