import type { DatabaseSync } from "node:sqlite";
import { concepts, fold } from "../glossary/index.ts";
import type { Item, Kind, Origin, Risk } from "../types.ts";

export const columns = [
  "id", "kind", "name", "description", "origin", "path", "repo", "license", "risk", "installs",
] as const satisfies readonly (keyof Item)[];

const descriptionHit = 0.6;
const keyTerms = 4;
const candidates = 100;
const maxIdeas = 8;

/** The visible items a search or a list is limited to. A category is a group or topic id. */
export interface Filter {
  kind?: Kind | undefined;
  category?: string | undefined;
  origin?: Origin | undefined;
  risk?: Risk | undefined;
}

interface Ranked {
  order: number;
  item: Item;
  nameLength: number;
  score: number;
}

/** Rows of node:sqlite have a null prototype and may carry extra columns. */
export function toItem(row: Record<string, unknown>): Item {
  return Object.fromEntries(columns.map((column) => [column, row[column]])) as unknown as Item;
}

/** The condition for a filter, and its values. */
export function where({ kind, category, origin, risk }: Filter): { sql: string; values: string[] } {
  const parts = ["risk != 'blocked'"];
  const values: string[] = [];
  for (const [column, value] of Object.entries({ kind, origin, risk })) {
    if (value === undefined) continue;
    parts.push(`${column} = ?`);
    values.push(value);
  }
  if (category !== undefined) {
    parts.push("id IN (SELECT id FROM item_topics WHERE topic = ? OR topic GLOB ? || '/*')");
    values.push(category, category);
  }
  return { sql: parts.join(" AND "), values };
}

/**
 * Score: share of the query's most distinctive terms the item matches,
 * weighted by rarity (name hit 1, description hit 0.6). The filters do not change the score.
 */
export function search(
  conn: DatabaseSync, query: string, limit = 8, kind?: Kind, category?: string, more: Pick<Filter, "origin" | "risk"> = {},
): [Item, number][] {
  const total = Number(conn.prepare("SELECT max(rowid) AS top FROM items").get()?.top ?? 0);
  const ideas = concepts(query);
  if (!total || ideas.length === 0 || limit < 1) return [];

  const statement = conn.prepare("SELECT rowid FROM items_fts WHERE items_fts MATCH ? LIMIT ?");
  const rowids = (match: string, most: number): number[] =>
    statement.all(match, most).map((row) => Number(row.rowid));

  const common = Math.max(100, Math.floor(total / 8));
  const matches = ideas.map((terms) => {
    const match = terms.map((term) => `"${term}"`).join(" OR ");
    return { match, rows: rowids(match, common + 1) };
  });
  // Words like "code" match an eighth of the catalog and say little, unless the query has nothing else.
  const rare = matches.filter((x) => x.rows.length <= common);
  // The work grows with the number of rows, so a long prompt is judged by its rarest words.
  const used = (rare.some((x) => x.rows.length > 0) ? rare : matches)
    .toSorted((a, b) => (a.rows.length || common) - (b.rows.length || common))
    .slice(0, maxIdeas);

  const { sql, values } = where({ category, ...more });
  const allowed = values.length === 0 ? undefined : new Set(
    conn.prepare(`SELECT rowid FROM items WHERE ${sql}`).all(...values).map((row) => Number(row.rowid)),
  );
  const weights: number[] = [];
  const points = new Map<number, number>();
  for (const { match, rows } of used) {
    // A term nobody uses still counts, so a query the catalog does not understand scores low.
    const weight = rows.length ? Math.log(1 + total / rows.length) : Math.log(1 + total) / 2;
    weights.push(weight);
    const named = new Set(rows.length ? rowids(`name : (${match})`, -1) : []);
    // The first rows of a common word may all be outside the filter.
    const hits = allowed && rows.length ? rowids(match, -1) : rows;
    for (const row of new Set([...named, ...hits])) {
      if (allowed && !allowed.has(row)) continue;
      points.set(row, (points.get(row) ?? 0) + weight * (named.has(row) ? 1 : descriptionHit));
    }
  }
  if (points.size === 0) return [];

  const ceiling = weights.sort((a, b) => b - a).slice(0, keyTerms).reduce((sum, weight) => sum + weight, 0);
  const highest = Float64Array.from(points.values()).sort().reverse();
  const floor = highest[Math.min(candidates, highest.length) - 1] ?? 0;
  const above: number[] = [];
  const level: number[] = [];
  for (const [row, value] of points) {
    if (value > floor) above.push(row);
    else if (value === floor) level.push(row);
  }

  const wanted = [...new Set(ideas.flat().flatMap((term) => term.split(/\s+/u)).filter(Boolean))];
  const ranked: Ranked[] = [];
  for (const rows of [above, level]) {
    const found = conn.prepare(
      `SELECT rowid, ${columns.join(", ")} FROM items WHERE risk != 'blocked'${kind ? " AND kind = ?" : ""} ` +
        `AND rowid IN (${rows.join(",")}) ORDER BY length(name), installs DESC LIMIT ${candidates}`,
    ).all(...(kind ? [kind] : []));
    for (const row of found) {
      const item = toItem(row);
      const share = (points.get(Number(row.rowid)) ?? 0) / ceiling;
      const words = fold(item.name).match(/[\p{L}\p{N}]+/gu) ?? [];
      const hits = words.filter((word) => wanted.some((x) => word.startsWith(x))).length;
      const focus = hits / Math.max(1, words.length);
      ranked.push({
        order: round(share + focus / 5, 2),
        item,
        nameLength: [...item.name].length,
        score: round(Math.min(1, share), 3),
      });
    }
  }
  ranked.sort(compare);

  const seen = new Set<string>();
  const results: [Item, number][] = [];
  for (const { item, score } of ranked) {
    const name = squash(item.name.slice(item.name.lastIndexOf(":") + 1));
    const key = `${item.kind}\n${name}\n${[...squash(item.description)].slice(0, 120).join("")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push([item, score]);
    if (results.length >= limit) break;
  }
  return results;
}

function compare(a: Ranked, b: Ranked): number {
  return b.order - a.order
    || Number(a.item.origin !== "installed") - Number(b.item.origin !== "installed")
    || Number(a.item.risk !== "safe") - Number(b.item.risk !== "safe")
    || b.item.installs - a.item.installs
    || a.nameLength - b.nameLength
    || Buffer.compare(Buffer.from(a.item.id), Buffer.from(b.item.id));
}

/** Ties go to the even digit, as Python rounds; toFixed sends them up. */
function round(value: number, digits: number): number {
  const doubled = value * 2 ** (digits + 1);
  if (Number.isInteger(doubled) && doubled % 2 === 1) {
    const lower = Math.floor(value * 10 ** digits);
    return (lower + (lower % 2)) / 10 ** digits;
  }
  return Number(value.toFixed(digits));
}

function squash(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
