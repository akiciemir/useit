// Which files of an upstream skill are fit to ship.
import { posix } from "node:path";
import { crc32 } from "node:zlib";
import { parseMarkdown } from "../packages/frontmatter/index.js";
import { length, stripChars, WS } from "./text.js";
export const MAX_POPULAR_BYTES = 170_000;
export const MAX_SKILL_BYTES = 24_000;
const MAX_SKILL_FILES = 100;
export const MAX_PATH = 150;
const MEDIA = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".mp3", ".mp4", ".wav", ".webm",
    ".mov", ".ttf", ".otf", ".woff", ".woff2", ".avif", ".ogg", ".ds_store"]);
// Harness instruction files would load by themselves, and nested git files would change what gets committed.
export const DROPPED = new Set(["claude.md", "agents.md", "gemini.md", "progress.md", "task_state.md", ".gitignore", ".gitattributes"]);
const ENGLISH = new Set(["the", "and", "to", "of", "for", "in", "with", "is", "or"]);
export class Skip extends Error {
}
export function safeName(name) {
    return stripChars(name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-"), "-.");
}
export function fnmatch(name, pattern) {
    const source = pattern.replace(/\*|\?|\[(!?)(\]?[^\]]*)\]|[\\^$.+()[\]{}|]/g, (token, not, set) => {
        if (token === "*")
            return ".*";
        if (token === "?")
            return ".";
        if (set !== undefined && token.length > 1)
            return `[${not ? "^" : ""}${set.replace(/[\\^[\]]/g, "\\$&")}]`;
        return `\\${token}`;
    });
    return new RegExp(`^(?:${source})$`, "su").test(name);
}
export function sketch(text) {
    const words = parseMarkdown(text).body.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
    const grams = new Set();
    for (let i = 0; i < Math.max(1, words.length - 4); i++)
        grams.add(crc32(words.slice(i, i + 5).join(" ")));
    const sample = new Set([...grams].filter((g) => g % 4 === 0));
    return sample.size ? sample : grams;
}
export function checkText(main) {
    const { body } = parseMarkdown(main);
    if (length(body) < 250)
        throw new Skip("too short");
    const prose = body.replace(/```[\s\S]*?(```|$)|`[^`\n]*`/g, " ");
    const words = prose.toLowerCase().match(/[\p{L}\p{Nl}\p{No}]+/gu) ?? [];
    const foreign = body.match(/(?![a-zA-Z])[\p{L}\p{Nl}\p{No}]/gu)?.length ?? 0;
    if (words.filter((x) => ENGLISH.has(x)).length < words.length * 0.02 || foreign > length(body) * 0.03) {
        throw new Skip("not English");
    }
    if (main.includes("CLAUDE_PLUGIN_ROOT") || (main.includes("PREREQUISITE") && main.includes("](../"))
        || /\]\(\.\.\/(?![\p{L}\p{N}_.-]+\/(SKILL\.md)?[)#])/u.test(main)) {
        throw new Skip("bound to its plugin or to files outside its folder");
    }
}
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const UNUSABLE = new RegExp('[<>:"|?*\\\\]|[. ](/|\\n?$)');
/** {relative path: bytes} for one skill folder, without media and harness files. */
export function pickFiles(files, folder, limit) {
    const kept = new Map();
    let size = 0;
    for (const [path, data] of files) {
        const relative = path.slice(folder.length + 1);
        const parts = relative.split("/").filter((p) => p && p !== ".");
        const name = parts.at(-1).toLowerCase();
        if (MEDIA.has(posix.extname(name)) || DROPPED.has(name) || name === ".ds_store"
            || parts.some((p) => p.startsWith(".git") || p === "evals"))
            continue;
        let text;
        try {
            text = utf8.decode(data);
        }
        catch {
            throw new Skip("binary file");
        }
        if (text.includes("\0"))
            throw new Skip("binary file");
        if (UNUSABLE.test(relative))
            throw new Skip("path not usable on Windows");
        kept.set(relative, data);
        size += data.length;
    }
    if (kept.size > MAX_SKILL_FILES || size > limit)
        throw new Skip("too large");
    if (new Set([...kept.keys()].map((k) => k.toLowerCase())).size !== kept.size)
        throw new Skip("path not usable on Windows");
    return kept;
}
export const splitThirdParty = (text) => text.split(new RegExp(`\\n-{3,}${WS}+Third-party component`, "u"))[0];
