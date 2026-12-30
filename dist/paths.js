import { homedir } from "node:os";
import { parse, sep } from "node:path";
import { fileURLToPath } from "node:url";
const separators = sep === "\\" ? /[\\/]+/ : /\/+/;
// path.normalize would collapse "..", which is wrong behind a symlink.
function tidy(path) {
    const root = parse(path).root;
    const parts = path.slice(root.length).split(separators).filter((part) => part !== "" && part !== ".");
    if (root === "" && parts[0] === "~")
        parts.splice(0, 1, ...tidy(homedir()).split(sep));
    let joined = root.replaceAll("/", sep) + parts.join(sep);
    if (joined.startsWith(sep + sep) && parts.length === 0 && !joined.endsWith(sep))
        joined += sep;
    return joined || ".";
}
function child(folder, name) {
    if (folder === ".")
        return name;
    return folder.endsWith(sep) ? folder + name : folder + sep + name;
}
export function home() {
    const override = process.env.USEIT_HOME;
    return override ? tidy(override) : child(tidy(homedir()), ".useit");
}
export function dbPath() {
    return child(home(), "catalog.db");
}
export function downloadsDir() {
    return child(home(), "skills");
}
export function bundledDir() {
    return fileURLToPath(new URL("../bundled", import.meta.url));
}
export function categoryDir() {
    return fileURLToPath(new URL("../catalog", import.meta.url));
}
