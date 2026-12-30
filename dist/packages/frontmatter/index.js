// Front matter of Markdown files. Every pass must stay linear: the input is untrusted.
export const MAX_FRONT_MATTER = 64_000;
// Python's str.isspace(): unlike JavaScript's \s it has \x1c-\x1f and \x85, and not \ufeff.
export const SPACE = "[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const WHITE = new RegExp(SPACE);
const NEWLINE = /\n/;
const QUOTES = /["']/;
const BLOCK = new RegExp(`^([|>])[-+0-9]*${SPACE}*(?:#.*)?$`, "s");
const COMMENT = new RegExp(`${SPACE}#`);
const DOUBLE = new RegExp(`^"((?:\\\\.|[^"\\\\])*)"${SPACE}*(?:#.*)?$`, "s");
const SINGLE = new RegExp(`^'((?:''|[^'])*)'${SPACE}*(?:#.*)?$`, "s");
const ESCAPES = new Map([["n", "\n"], ["t", "\t"], ["r", "\r"], ["0", ""]]);
// Loops, not /x+$/: that is quadratic on a long inner run.
function start(text, drop) {
    let i = 0;
    while (i < text.length && drop.test(text.charAt(i)))
        i++;
    return i;
}
export function trimEnd(text, drop = WHITE) {
    let end = text.length;
    while (end > 0 && drop.test(text.charAt(end - 1)))
        end--;
    return text.slice(0, end);
}
export function trim(text, drop = WHITE) {
    return trimEnd(text.slice(start(text, drop)), drop);
}
function codePoints(text) {
    let count = text.length;
    for (let i = 0; i < text.length; i++) {
        const code = text.codePointAt(i) ?? 0;
        if (code > 0xffff) {
            count--;
            i++;
        }
    }
    return count;
}
export function parseMarkdown(text) {
    const clean = text.slice(start(text, /\ufeff/)).replace(/\r\n?/g, "\n");
    const lines = clean.slice(start(clean, WHITE)).split("\n");
    if (trimEnd(lines[0] ?? "") === "---") {
        let size = 0;
        for (let end = 1; end < lines.length; end++) {
            const line = lines[end] ?? "";
            size += codePoints(line) + 1;
            if (size > MAX_FRONT_MATTER)
                break;
            const mark = trimEnd(line);
            if (mark === "---" || mark === "...") {
                return { meta: frontMatter(lines.slice(1, end)), body: trim(lines.slice(end + 1).join("\n"), NEWLINE) };
            }
        }
    }
    return { meta: {}, body: lines.join("\n") };
}
function frontMatter(lines) {
    const meta = new Map();
    let i = 0;
    while (i < lines.length) {
        const line = lines[i++] ?? "";
        const colon = line.indexOf(":");
        if (colon <= 0 || " \t#[{".includes(line.charAt(0)))
            continue;
        let value = line.slice(colon + 1);
        if (value && !WHITE.test(value.charAt(0)))
            continue;
        const key = trim(trim(line.slice(0, colon)), QUOTES);
        value = trim(value);
        const first = i;
        const quote = value.charAt(0);
        let isOpen = (quote === "'" || quote === '"') && !closes(value.slice(1), quote);
        // Unindented "- x" lines after an empty value are still that key's list.
        for (; i < lines.length; i++) {
            const next = lines[i] ?? "";
            if (!(isOpen || !trim(next) || next.startsWith(" ") || next.startsWith("\t") || (!value && next.startsWith("- "))))
                break;
            isOpen = isOpen && !closes(next, quote);
        }
        meta.set(key, parseValue(value, lines.slice(first, i)));
    }
    // fromEntries makes "__proto__" an ordinary own key.
    return Object.fromEntries(meta);
}
function closes(line, quote) {
    return line.replace(quote === "'" ? /''/g : /\\./gs, "").includes(quote);
}
function parseValue(value, more) {
    const block = BLOCK.exec(value);
    if (block) {
        let indent = Infinity;
        for (const line of more) {
            if (trim(line))
                indent = Math.min(indent, start(line, WHITE));
        }
        if (indent === Infinity)
            indent = 0;
        const body = trim(more.map((line) => trimEnd(line.slice(indent))).join("\n"), NEWLINE);
        return block[1] === "|" ? body : body.replace(/(?<!\n)\n(?!\n)/g, " ");
    }
    const extra = more.map((line) => trim(line)).filter((line) => line && !line.startsWith("#"));
    if (!value && extra.length && extra.every((x) => x === "-" || x.startsWith("- "))) {
        return extra.map((x) => scalar(trim(x.slice(1))));
    }
    const text = trim([value, ...extra].join(" "));
    if (text.startsWith("[") && text.endsWith("]")) {
        return text.slice(1, -1).split(",").map((x) => trim(x)).filter(Boolean).map(scalar);
    }
    return scalar(text);
}
function scalar(text) {
    if (text.startsWith('"')) {
        const match = DOUBLE.exec(text);
        return match ? (match[1] ?? "").replace(/\\(.)/gs, (_, c) => ESCAPES.get(c) ?? c) : text;
    }
    if (text.startsWith("'")) {
        const match = SINGLE.exec(text);
        return match ? (match[1] ?? "").replace(/''/g, "'") : text;
    }
    const comment = COMMENT.exec(text);
    return comment ? text.slice(0, comment.index) : text;
}
