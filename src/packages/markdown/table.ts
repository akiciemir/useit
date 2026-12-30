import { parseInline } from "./inline.ts";
import type { Align, Block, Inline } from "./types.ts";

const MAX_COLUMNS = 64;

function cellsOf(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let cell = "";
  for (let at = text[0] === "|" ? 1 : 0; at < text.length; at++) {
    if (text[at] === "\\" && text[at + 1] === "|") {
      cell += "|";
      at++;
    } else if (text[at] === "|") {
      cells.push(cell);
      cell = "";
    } else cell += text[at];
  }
  if (cell.trim()) cells.push(cell);
  return cells;
}

function alignOf(line: string): Align[] | undefined {
  const cells = cellsOf(line).map((cell) => cell.trim());
  if (cells.length === 0 || !cells.every((cell) => /^:?-+:?$/.test(cell))) return undefined;
  return cells.map((cell) => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : cell.startsWith(":") ? "left" : "");
}

export function isTableStart(lines: string[], at: number): boolean {
  const head = lines[at]!;
  const rule = lines[at + 1];
  if (!rule || !head.includes("|") || !rule.includes("-") || !/^[ |:-]+$/.test(rule)) return false;
  const columns = alignOf(rule)?.length ?? 0;
  return columns > 0 && columns <= MAX_COLUMNS && cellsOf(head).length === columns;
}

export function parseTable(lines: string[], at: number): { block: Block; end: number } {
  const align = alignOf(lines[at + 1]!)!;
  const row = (line: string): Inline[][] => cellsOf(line).slice(0, align.length).map((cell) => parseInline(cell.trim()));
  const head = row(lines[at]!);
  const rows: Inline[][][] = [];
  let end = at + 2;
  for (; end < lines.length && lines[end]!.includes("|"); end++) rows.push(row(lines[end]!));
  return { block: { type: "table", align, head, rows }, end };
}
