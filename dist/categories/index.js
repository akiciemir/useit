import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fold } from "../glossary/index.js";
import { categoryDir } from "../paths.js";
export class UnknownCategory extends Error {
    name = "UnknownCategory";
}
export function readGroups() {
    return JSON.parse(readFileSync(join(categoryDir(), "categories.json"), "utf8")).groups;
}
/** The group with this id, or the group of the topic with this id. */
export function findGroup(id) {
    const groups = readGroups();
    const found = groups.find((group) => group.id === id || group.topics.some((topic) => topic.id === id));
    if (found)
        return found;
    const near = groups.flatMap((group) => [group, ...group.topics])
        .map((entry) => ({ id: entry.id, score: Math.max(...[entry.id, entry.en, entry.tr].map((x) => likeness(id, x))) }))
        .filter((entry) => entry.score >= 0.4)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
    const hint = near.length ? ` Did you mean ${near.map((entry) => entry.id).join(", ")}?` : "";
    throw new UnknownCategory(`Unknown category ${JSON.stringify(id)}.${hint} See all with useit_categories or \`useit categories\`.`);
}
/** Dice coefficient of the letter pairs. For a topic id, its part after the group counts too. */
function likeness(a, b) {
    const pairs = (text) => {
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
export function topicsOf(conn, id) {
    const row = conn.prepare("SELECT group_concat(topic, ', ') AS topics FROM item_topics WHERE id = ?").get(id);
    return String(row?.["topics"] ?? "");
}
/** Visible items per group id and per topic id. An item with two topics of one group counts once for the group. */
export function countCategories(conn) {
    const count = (category) => conn.prepare(`SELECT ${category} AS category, count(DISTINCT t.id) AS amount FROM item_topics t JOIN items USING (id) ` +
        "WHERE risk != 'blocked' GROUP BY 1").all().map((row) => [String(row["category"]), Number(row["amount"])]);
    return new Map([...count("topic"), ...count("substr(topic, 1, instr(topic, '/') - 1)")]);
}
