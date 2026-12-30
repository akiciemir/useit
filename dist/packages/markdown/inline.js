// Both limits keep hostile input linear and the tree shallow.
const MAX_OPEN = 32;
const MAX_ADDRESS = 1000;
const WORD = /[\p{L}\p{N}_]/u;
const SPACE = /\s/;
const PUNCTUATION = /[!-/:-@[-`{-~]/;
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&nbsp;": "\u00a0" };
const URL_END = /[\s<>[\]()`"|*]/;
function runLength(text, at) {
    let end = at + 1;
    while (end < text.length && text[end] === text[at])
        end++;
    return end - at;
}
// For every backtick run: where the next run of the same length starts.
function pairTicks(text) {
    const runs = [];
    for (let at = text.indexOf("`"); at >= 0; at = text.indexOf("`", at)) {
        const length = runLength(text, at);
        runs.push([at, length]);
        at += length;
    }
    const pairs = new Map();
    const later = new Map();
    for (const [at, length] of runs.reverse()) {
        const next = later.get(length);
        if (next !== undefined)
            pairs.set(at, next);
        later.set(length, at);
    }
    return pairs;
}
function address(text, open) {
    const limit = Math.min(text.length, open + MAX_ADDRESS);
    let depth = 0;
    let at = open + 1;
    for (; at < limit; at++) {
        const char = text[at];
        if (char === "\\")
            at++;
        else if (char === "(")
            depth++;
        else if (char === ")" && depth-- === 0)
            break;
    }
    if (at >= limit)
        return undefined;
    const inside = text.slice(open + 1, at);
    const title = inside.trim().search(/\s["'(]/);
    let href = title < 0 ? inside.trim() : inside.trim().slice(0, title);
    if (href.startsWith("<") && href.endsWith(">"))
        href = href.slice(1, -1);
    else if (SPACE.test(href))
        return undefined;
    return { href: href.replace(/\\([!-/:-@[-`{-~])/g, "$1"), end: at + 1 };
}
export function plain(nodes) {
    return nodes.map((node) => {
        if (node.type === "text" || node.type === "code")
            return node.text;
        if (node.type === "break")
            return " ";
        return node.type === "image" ? node.alt : plain(node.children);
    }).join("");
}
export function parseInline(text) {
    const nodes = [];
    const open = [];
    const waiting = { "*": 0, "_": 0, "~": 0, "[": 0, "![": 0 };
    const ticks = pairTicks(text);
    let buffer = "";
    let at = 0;
    const flush = () => {
        if (buffer)
            nodes.push({ type: "text", text: buffer });
        buffer = "";
    };
    const push = (mark, count, shown) => {
        flush();
        if (open.length === MAX_OPEN)
            waiting[open.shift().mark]--;
        open.push({ mark, count, at: nodes.length });
        waiting[mark]++;
        nodes.push({ type: "text", text: shown });
    };
    const pop = () => {
        const last = open.pop();
        waiting[last.mark]--;
        return last;
    };
    const emphasis = (mark, length) => {
        const before = text[at - 1] ?? " ";
        const after = text[at + length] ?? " ";
        const opens = !SPACE.test(after) && !(PUNCTUATION.test(after) && WORD.test(before)) && !(mark === "_" && WORD.test(before));
        const closes = !SPACE.test(before) && !(PUNCTUATION.test(before) && WORD.test(after)) && !(mark === "_" && WORD.test(after));
        let left = length;
        while (closes && left > 0 && waiting[mark] > 0) {
            flush();
            while (open.at(-1).mark !== mark)
                pop();
            const opener = open.at(-1);
            const used = mark === "~" || (opener.count >= 2 && left >= 2) ? 2 : 1;
            const children = nodes.splice(opener.at + 1);
            opener.count -= used;
            left -= used;
            const shown = nodes[opener.at];
            if (shown?.type === "text")
                shown.text = mark.repeat(opener.count);
            if (opener.count === 0) {
                nodes.pop();
                pop();
            }
            nodes.push({ type: mark === "~" ? "strike" : used === 2 ? "strong" : "em", children });
        }
        if (left > 0 && opens)
            push(mark, left, mark.repeat(left));
        else
            buffer += mark.repeat(left);
        at += length;
    };
    const closeBracket = () => {
        at++;
        if (waiting["["] + waiting["!["] === 0) {
            buffer += "]";
            return;
        }
        while (open.at(-1).mark !== "[" && open.at(-1).mark !== "![")
            pop();
        const opener = pop();
        const target = text[at] === "(" ? address(text, at) : undefined;
        if (!target) {
            buffer += "]";
            return;
        }
        flush();
        const children = nodes.splice(opener.at).slice(1);
        at = target.end;
        if (opener.mark === "![")
            nodes.push({ type: "image", alt: plain(children), href: target.href });
        else
            nodes.push({ type: "link", href: target.href, children });
    };
    const autolink = (start, closing) => {
        if (!/^https?:\/\/[^/]/.test(text.slice(start, start + 9)))
            return false;
        let end = start;
        while (end < text.length && !URL_END.test(text[end]))
            end++;
        if (closing && text[end] !== closing)
            return false;
        if (!closing)
            while (/[.,;:!?'_~]/.test(text[end - 1]))
                end--;
        const href = text.slice(start, end);
        if (/^https?:\/\/$/.test(href))
            return false;
        flush();
        nodes.push({ type: "link", href, children: [{ type: "text", text: href }] });
        at = end + closing.length;
        return true;
    };
    while (at < text.length) {
        const char = text[at];
        if (char === "`") {
            const length = runLength(text, at);
            const end = ticks.get(at);
            if (end === undefined) {
                buffer += text.slice(at, at + length);
                at += length;
                continue;
            }
            flush();
            let code = text.slice(at + length, end).replaceAll("\n", " ");
            if (code.startsWith(" ") && code.endsWith(" ") && code.trim())
                code = code.slice(1, -1);
            nodes.push({ type: "code", text: code });
            at = end + length;
        }
        else if (char === "\\" && at + 1 < text.length && (text[at + 1] === "\n" || PUNCTUATION.test(text[at + 1]))) {
            if (text[at + 1] === "\n") {
                flush();
                nodes.push({ type: "break" });
            }
            else
                buffer += text[at + 1];
            at += 2;
        }
        else if (char === "*" || char === "_" || char === "~") {
            const length = runLength(text, at);
            if (length <= 3 && (char !== "~" || length === 2))
                emphasis(char, length);
            else {
                buffer += text.slice(at, at + length);
                at += length;
            }
        }
        else if (char === "[") {
            push("[", 1, "[");
            at++;
        }
        else if (char === "!" && text[at + 1] === "[") {
            push("![", 1, "![");
            at += 2;
        }
        else if (char === "]")
            closeBracket();
        else if (char === "\n") {
            if (text[at - 1] === " " && text[at - 2] === " ") {
                buffer = buffer.trimEnd();
                flush();
                nodes.push({ type: "break" });
            }
            else
                buffer += " ";
            at++;
        }
        else if (char === "&") {
            const entity = /^&(?:amp|lt|gt|quot|#39|nbsp);/.exec(text.slice(at, at + 6))?.[0];
            buffer += entity ? ENTITIES[entity] : "&";
            at += entity?.length ?? 1;
        }
        else if (char === "<" && text.startsWith("http", at + 1) && autolink(at + 1, ">"))
            continue;
        else if (char === "h" && text.startsWith("http", at) && !WORD.test(text[at - 1] ?? " ") && autolink(at, ""))
            continue;
        else {
            buffer += char;
            at++;
        }
    }
    flush();
    return nodes;
}
