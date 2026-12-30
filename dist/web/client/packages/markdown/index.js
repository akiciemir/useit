import { parseInline } from "./inline.js";
import { parseTable, isTableStart } from "./table.js";
export { plain } from "./inline.js";
// Deeper lists and quotes stay text, so that every line is read a fixed number of times.
const MAX_DEPTH = 8;
const HEADING = /^(#{1,6})(?:[ \t]|$)/;
const MARKER = /^([-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
function indentOf(line) {
    let at = 0;
    while (line[at] === " ")
        at++;
    return at;
}
function isRule(line) {
    const char = line[0];
    if (char !== "-" && char !== "*" && char !== "_")
        return false;
    let count = 0;
    for (const each of line) {
        if (each === char)
            count++;
        else if (each !== " ")
            return false;
    }
    return count >= 3;
}
function fenceOf(line) {
    const char = line[0];
    if (char !== "`" && char !== "~")
        return "";
    let end = 1;
    while (line[end] === char)
        end++;
    return end >= 3 && !(char === "`" && line.includes("`", end)) ? line.slice(0, end) : "";
}
function startsBlock(line) {
    const text = line.trimStart();
    return line.length - text.length < 4
        && (text.startsWith(">") || HEADING.test(text) || MARKER.test(text) || isRule(text.trimEnd()) || fenceOf(text) !== "");
}
function headingText(line) {
    const text = line.trim();
    let end = text.length;
    while (text[end - 1] === "#")
        end--;
    return end === 0 || text[end - 1] === " " ? text.slice(0, end).trimEnd() : text;
}
function parseLines(lines, depth) {
    const blocks = [];
    let at = 0;
    const fenced = (indent, fence) => {
        const lang = lines[at].trimStart().slice(fence.length).trim().split(/\s/, 1)[0] ?? "";
        const code = [];
        for (at++; at < lines.length; at++) {
            const line = lines[at];
            const text = line.trim();
            if (text.startsWith(fence) && fenceOf(text) === text) {
                at++;
                break;
            }
            code.push(line.slice(Math.min(indent, indentOf(line))));
        }
        blocks.push({ type: "code", lang, text: code.join("\n") });
    };
    const list = (first) => {
        const ordered = /\d/.test(first[0]);
        const kind = first.at(-1);
        const items = [];
        while (at < lines.length) {
            const line = lines[at];
            const indent = indentOf(line);
            const text = line.slice(indent);
            const marker = MARKER.exec(text)?.[1];
            if (indent > 3 || !marker || marker.at(-1) !== kind || isRule(text.trimEnd()))
                break;
            let rest = text.slice(marker.length);
            const gap = indentOf(rest);
            const content = indent + marker.length + (gap > 4 || !rest.trim() ? 1 : gap);
            rest = rest.slice(gap > 4 ? 1 : gap);
            const task = /^\[([ xX])\] /.exec(rest);
            const inner = [task ? rest.slice(4) : rest];
            let blank = false;
            for (at++; at < lines.length; at++) {
                const next = lines[at];
                if (!next.trim())
                    blank = true;
                else if (indentOf(next) >= content)
                    blank = false;
                else if (blank || startsBlock(next))
                    break;
                inner.push(next.slice(Math.min(content, indentOf(next))));
            }
            items.push({ checked: task ? task[1] !== " " : undefined, blocks: parseLines(inner, depth + 1) });
        }
        blocks.push({ type: "list", ordered, start: ordered ? Number.parseInt(first, 10) : 1, items });
    };
    const paragraph = () => {
        const text = [];
        let level = 0;
        for (; at < lines.length; at++) {
            const line = lines[at];
            const bare = line.trim();
            if (!bare)
                break;
            if (text.length > 0) {
                if (/^(?:=+|-+)$/.test(bare) && indentOf(line) < 4) {
                    level = bare[0] === "=" ? 1 : 2;
                    at++;
                    break;
                }
                if ((depth < MAX_DEPTH && startsBlock(line)) || isTableStart(lines, at))
                    break;
            }
            text.push(line.trimStart());
        }
        const children = parseInline(text.join("\n").trimEnd());
        blocks.push(level ? { type: "heading", level, children } : { type: "paragraph", children });
    };
    while (at < lines.length) {
        const line = lines[at];
        const indent = indentOf(line);
        const text = line.slice(indent).trimEnd();
        if (!text) {
            at++;
            continue;
        }
        if (indent > 3) {
            const code = [];
            for (; at < lines.length && (indentOf(lines[at]) > 3 || !lines[at].trim()); at++)
                code.push(lines[at].slice(4));
            blocks.push({ type: "code", lang: "", text: code.join("\n").trimEnd() });
            continue;
        }
        const heading = HEADING.exec(text);
        const fence = fenceOf(text);
        const marker = MARKER.exec(text)?.[1];
        if (heading) {
            blocks.push({ type: "heading", level: heading[1].length, children: parseInline(headingText(text.slice(heading[1].length))) });
            at++;
        }
        else if (fence)
            fenced(indent, fence);
        else if (isRule(text)) {
            blocks.push({ type: "rule" });
            at++;
        }
        else if (text.startsWith(">") && depth < MAX_DEPTH) {
            const inner = [];
            for (; at < lines.length && lines[at].trimStart().startsWith(">"); at++)
                inner.push(lines[at].trimStart().replace(/^> ?/, ""));
            blocks.push({ type: "quote", blocks: parseLines(inner, depth + 1) });
        }
        else if (marker && depth < MAX_DEPTH)
            list(marker);
        else if (isTableStart(lines, at)) {
            const table = parseTable(lines, at);
            blocks.push(table.block);
            at = table.end;
        }
        else
            paragraph();
    }
    return blocks;
}
export function parseMarkdown(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n")
        .map((line) => line.replace(/^[ \t]+/, (space) => space.replaceAll("\t", "    ")));
    return parseLines(lines, 0);
}
