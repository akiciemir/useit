import { hiddenText, loadedCode } from "./hidden.js";
import { NEGATED } from "./negated.js";
import { find, matches, rx } from "./regex.js";
import { BLOCK, DEFENDS, DOCUMENTED, HIDE, LEAK, OVERRIDES, SECRET_FILE, SECRET_WORDS, SEND, WARN } from "./rules.js";
import { ahead, back, countUpTo, lineCounter } from "./text.js";
import { isAscii, unformatted, views } from "./views.js";
const MAX_MATCHES = 200;
const FENCE = rx(String.raw `^[ \t]{0,12}(?:\x60\x60\x60|~~~)`);
const QUOTES = "\"'`\u201c\u2018\u00ab";
function spansOf(pattern, text) {
    const spans = [];
    for (const { 0: match, index } of matches(pattern, text)) {
        spans.push([index, index + match.length]);
        if (spans.length === MAX_MATCHES)
            break;
    }
    return spans;
}
/** Spans of HTML comments outside code fences, where a reader of the rendered page misses them. */
function commentsIn(text) {
    const spans = [];
    const fences = Array.from(matches(FENCE, text), (match) => match.index);
    let start = text.indexOf("<!--");
    while (start >= 0) {
        const end = text.indexOf("-->", start);
        const at = end >= 0 ? end : text.length;
        if (countUpTo(fences, start) % 2 === 0)
            spans.push([start, at]);
        start = text.indexOf("<!--", at);
    }
    return spans;
}
/** Spans where a credential file and a network send stand close together. */
function leaksIn(text) {
    return spansOf(SECRET_FILE, text).filter(([start, end]) => (find(SEND, text.slice(0, ahead(text, end, 300)), back(text, start, 300))));
}
/** Return findings, and matches per rule and line. A line with no more matches than in an earlier view is settled. */
function matchRules(text, judged) {
    const found = [];
    const seen = new Map();
    const lower = text.toLowerCase().replaceAll("\n", " ");
    const lineAt = lineCounter(text);
    const has = (needles) => needles.some((needle) => lower.includes(needle));
    let comments;
    for (const { label, pattern, needles } of BLOCK) {
        const spans = has(needles) ? spansOf(pattern, text) : [];
        if (label === LEAK && has(SECRET_WORDS))
            spans.push(...leaksIn(text));
        const keys = spans.map(([start]) => `${lineAt(start)}:${label}`);
        for (const key of keys)
            seen.set(key, (seen.get(key) ?? 0) + 1);
        let first;
        for (const [i, [start, end]] of spans.entries()) {
            const key = keys[i] ?? "";
            if ((seen.get(key) ?? 0) <= (judged.get(key) ?? 0))
                continue;
            // "Never deploy without telling the user" is good advice.
            if (label === HIDE && text.slice(start, start + 7).toLowerCase() === "without"
                && find(NEGATED, text.slice(back(text, start, 120), start)))
                continue;
            comments ??= commentsIn(text);
            const hidden = comments.some(([from, to]) => from <= start && start < to);
            const quoted = label === OVERRIDES && start > 0 && QUOTES.includes(text.charAt(start - 1));
            if (quoted && !hidden) {
                const before = text.slice(back(text, start, 300), start);
                const [after = ""] = text.slice(end, ahead(text, end, 300)).split("\n", 1);
                if (find(DEFENDS, before.slice(before.lastIndexOf("\n") + 1) + after))
                    continue;
            }
            const around = text.slice(back(text, start, 400), ahead(text, end, 200));
            if (hidden || !(quoted || find(DOCUMENTED, around))) {
                first = ["blocked", lineAt(start), label];
                break;
            }
            first ??= ["warn", lineAt(start), `mentions a pattern that ${label}`];
        }
        if (first)
            found.push(first);
    }
    for (const { label, pattern, needles } of WARN) {
        const match = has(needles) ? find(pattern, text) : null;
        if (match)
            found.push(["warn", lineAt(match.index), label]);
    }
    return [found, seen];
}
/** Return at most one finding per rule and view. */
export function scanText(raw, markdown, binary) {
    const text = raw.replace(/\r\n?/g, "\n");
    const lineAt = lineCounter(text);
    const found = [];
    // In a binary file such as a PDF, random bytes form invisible characters by chance.
    if (!binary && !isAscii(text))
        for (const [risk, at, label] of hiddenText(text))
            found.push([risk, lineAt(at), label]);
    if (markdown)
        for (const [at, label] of loadedCode(text))
            found.push(["warn", lineAt(at), label]);
    const judged = new Map();
    for (const spelling of new Set([text, unformatted(text)])) {
        for (const view of views(spelling)) {
            const [matched, seen] = matchRules(view, judged);
            found.push(...matched);
            for (const [key, count] of seen)
                judged.set(key, Math.max(count, judged.get(key) ?? 0));
        }
    }
    return found;
}
