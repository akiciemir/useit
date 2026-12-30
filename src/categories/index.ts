import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { fold } from "../glossary/index.ts";
import { categoryDir } from "../paths.ts";

export interface Topic {
  id: string;
  en: string;
  tr: string;
  covers: string;
}

export interface Group {
  id: string;
  en: string;
  tr: string;
  topics: Topic[];
}

export class UnknownCategory extends Error {
  override name = "UnknownCategory";
}

export function readGroups(): Group[] {
  return JSON.parse(readFileSync(join(categoryDir(), "categories.json"), "utf8")).groups;
}

/** The group with this id, or the group of the topic with this id. */
export function findGroup(id: string): Group {
  const groups = readGroups();
  const found = groups.find((group) => group.id === id || group.topics.some((topic) => topic.id === id));
  if (found) return found;
  const near = groups.flatMap((group) => [group, ...group.topics])
    .map((entry) => ({ id: entry.id, score: Math.max(...[entry.id, entry.en, entry.tr].map((x) => likeness(id, x))) }))
    .filter((entry) => entry.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  const hint = near.length ? ` Did you mean ${near.map((entry) => entry.id).join(", ")}?` : "";
  throw new UnknownCategory(`Unknown category ${JSON.stringify(id)}.${hint} See all with useit_categories or \`useit categories\`.`);
}

/** Dice coefficient of the letter pairs. For a topic id, its part after the group counts too. */
function likeness(a: string, b: string): number {
  const pairs = (text: string) => {
    const letters = ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
    return new Set(Array.from({ length: letters.length - 1 }, (_, i) => letters.slice(i, i + 2)));
  };
  const left = pairs(a);
  return Math.max(...[b, b.slice(b.indexOf("/") + 1)].map((text) => {
    const right = pairs(text);
    return (2 * [...left].filter((pair) => right.has(pair)).length) / (left.size + right.size);
  }));
}

/** The topics of an item as "a/b, c/d", empty when it has none. */
export function topicsOf(conn: DatabaseSync, id: string): string {
  const row = conn.prepare("SELECT group_concat(topic, ', ') AS topics FROM item_topics WHERE id = ?").get(id);
  return String(row?.["topics"] ?? "");
}

/** Visible items per group id and per topic id. An item with two topics of one group counts once for the group. */
export function countCategories(conn: DatabaseSync): Map<string, number> {
  const count = (category: string) =>
    conn.prepare(
      `SELECT ${category} AS category, count(DISTINCT t.id) AS amount FROM item_topics t JOIN items USING (id) ` +
        "WHERE risk != 'blocked' GROUP BY 1",
    ).all().map((row): [string, number] => [String(row["category"]), Number(row["amount"])]);
  return new Map([...count("topic"), ...count("substr(topic, 1, instr(topic, '/') - 1)")]);
}
