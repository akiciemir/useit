import { parseInline } from "./inline.js";
const MAX_COLUMNS = 64;
function cellsOf(line) {
    const text = line.trim();
    const cells = [];
    let cell = "";
    for (let at = text[0] === "|" ? 1 : 0; at < text.length; at++) {
        if (text[at] === "\\" && text[at + 1] === "|") {
            cell += "|";
            at++;
        }
        else if (text[at] === "|") {
            cells.push(cell);
            cell = "";
        }
        else
            cell += text[at];
    }
    if (cell.trim())
        cells.push(cell);
    return cells;
}
function alignOf(line) {
    const cells = cellsOf(line).map((cell) => cell.trim());
    if (cells.length === 0 || !cells.every((cell) => /^:?-+:?$/.test(cell)))
        return undefined;
    return cells.map((cell) => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : cell.startsWith(":") ? "left" : "");
}
export function isTableStart(lines, at) {
    const head = lines[at];
    const rule = lines[at + 1];
    if (!rule || !head.includes("|") || !rule.includes("-") || !/^[ |:-]+$/.test(rule))
        return false;
    const columns = alignOf(rule)?.length ?? 0;
    return columns > 0 && columns <= MAX_COLUMNS && cellsOf(head).length === columns;
}
export function parseTable(lines, at) {
    const align = alignOf(lines[at + 1]);
    const row = (line) => cellsOf(line).slice(0, align.length).map((cell) => parseInline(cell.trim()));
    const head = row(lines[at]);
    const rows = [];
    let end = at + 2;
    for (; end < lines.length && lines[end].includes("|"); end++)
        rows.push(row(lines[end]));
    return { block: { type: "table", align, head, rows }, end };
}
