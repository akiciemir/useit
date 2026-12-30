// Decides for every downloaded skill whether its files may go into the library.
import { hash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { Source } from "../bundle/git.js";
import { ALLOWED, classify } from "../bundle/licenses.js";
import { AAS } from "../bundle/lock.js";
import { DROPPED, Skip } from "../bundle/selection.js";
import { folderTerms, sameOrigin } from "../bundle/terms.js";
import { compare, length } from "../bundle/text.js";
import { categoryDir, downloadsDir } from "../paths.js";
import { readManifest } from "../download/catalog.js";
import { parseMarkdown } from "../packages/frontmatter/index.js";
import { scan } from "../safety/index.js";
import { foreignContent } from "./foreign.js";
import { collectionTexts, Origin, partLicenses } from "./origin.js";
import { findSecrets } from "./secrets.js";
import { plain } from "./text.js";
import { slot } from "./types.js";
/** Leaves room for the folder of a clone in the 260 characters Windows allows. */
export const MAX_PATH = 180;
export const MAX_FILE = 1_000_000;
export async function select(work, lockFile) {
    const labels = JSON.parse(readFileSync(join(categoryDir(), "labels.json"), "utf8"));
    const selection = { entries: [], blocked: [], secrets: [] };
    for (const name of readdirSync(downloadsDir()).sort(compare)) {
        const folder = join(downloadsDir(), name);
        const manifest = readManifest(folder);
        if (!manifest?.items.length)
            continue;
        const source = await Source.open(work, manifest.repo, manifest.commit);
        const texts = manifest.repo === AAS ? await collectionTexts(source, work, lockFile) : new Map();
        const origin = new Origin(source, texts);
        for (const item of manifest.items)
            judge(item, folder, manifest, origin, labels[item.id] ?? ["other/general"], selection);
        console.log(`${String(manifest.items.length).padStart(5)}  ${manifest.repo}`);
    }
    selection.entries.sort((a, b) => compare(a.item.id, b.item.id));
    return selection;
}
function judge(item, root, manifest, origin, topics, out) {
    const name = item.path.split("/")[1];
    const listed = Object.keys(manifest.files).filter((path) => path.startsWith(`${name}/`)).sort(compare);
    const files = new Map();
    const paths = new Map();
    for (const path of listed) {
        const full = join(root, path);
        const data = existsSync(full) ? readFileSync(full) : undefined;
        if (!data || hash("sha256", data, "hex").slice(0, 16) !== manifest.files[path])
            continue;
        files.set(path.slice(name.length + 1), data);
        paths.set(path.slice(name.length + 1), full);
    }
    const damaged = files.size < listed.length;
    const report = files.size ? scan(join(root, name)) : { risk: "warn", reasons: [] };
    if (report.risk === "blocked") {
        out.blocked.push([item.id, report.reasons]);
        return;
    }
    const folder = origin.locate(name, files);
    const entry = {
        item: { ...item, risk: damaged ? "warn" : report.risk }, topics, commit: manifest.commit, folder, reason: "",
        warnings: damaged ? ["files were missing after the download, probably removed by antivirus software", ...report.reasons] : report.reasons,
        files: paths, given: undefined, credit: "",
    };
    out.entries.push(entry);
    for (const path of paths.keys()) {
        const parts = path.toLowerCase().split("/");
        if (DROPPED.has(parts.at(-1)) || parts.some((part) => part.startsWith(".git")))
            paths.delete(path);
    }
    const secrets = [...new Set([...files.values()].flatMap((data) => findSecrets(data.toString("utf8"))))];
    if (secrets.length)
        out.secrets.push([item.id, secrets]);
    if (damaged)
        entry.reason = "files are missing";
    else if (secrets.length)
        entry.reason = "contains what looks like a real credential";
    else if (folder === undefined)
        entry.reason = "not found in its repository";
    else {
        const found = license(folder, files, origin, entry);
        if (typeof found === "string")
            entry.reason = found;
        else
            entry.given = found;
    }
    if (!entry.reason && [...paths.keys()].some((path) => length(`${slot(entry)}/${path}`) > MAX_PATH))
        entry.reason = "path too long for Windows";
    if (!entry.reason && [...files.values()].some((data) => data.length > MAX_FILE))
        entry.reason = "file over 1 MB";
}
/** The license that lets us copy the folder, or why none does. */
function license(folder, files, origin, entry) {
    const foreign = foreignContent(entry.item.id);
    if (foreign)
        return `license: ${foreign}`;
    const { meta } = parseMarkdown(files.get("SKILL.md").toString("utf8"));
    const collected = origin.entries.get(folder);
    const given = origin.given(folder);
    if (origin.source.repo === AAS && (!given || !sameOrigin(meta, given.terms))) {
        return "license: the collection names no license text that confirms its claim";
    }
    if (!given)
        return "license: none found";
    let found;
    try {
        found = folderTerms(folder, files, meta, given);
    }
    catch (error) {
        if (!(error instanceof Skip))
            throw error;
        return "license: the skill states other terms than the license text, or terms that are not on the allowed list";
    }
    if (!ALLOWED.has(found.license)) {
        return found.terms[1] ? "license: the license text is not on the allowed list or mixes several" : "license: the repository has no license text";
    }
    if (partLicenses(files).some((text) => !ALLOWED.has(classify(text))))
        return "license: a part inside the skill has other or unclear terms";
    const notice = found.terms[2] || given.terms[2];
    const credit = [meta["author"], collected?.source, collected?.license_attribution].filter((x) => typeof x === "string" && x);
    entry.credit = plain(credit.join("; "), 300);
    return { license: found.license, terms: [posix.normalize(found.terms[0]), found.terms[1], notice] };
}
