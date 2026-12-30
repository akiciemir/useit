import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { categoryDir } from "../paths.ts";
import { transaction } from "../store/index.ts";
import { classifier } from "./classify.ts";
import { readGroups } from "./index.ts";

export const UNSURE = "other/general";

/** Give every item without a category one: from the labels, else from the most similar labelled items. */
export function syncCategories(conn: DatabaseSync): void {
  const path = join(categoryDir(), "labels.json");
  if (!existsSync(path)) return;
  const text = readFileSync(path);
  const stamp = createHash("sha1").update(text).digest("hex");
  // Another set of labels makes every stored category old. Triggers drop those of a deleted or changed item.
  const current = conn.prepare("SELECT 1 FROM topic_source WHERE stamp = ?").get(stamp) !== undefined;
  const items = conn.prepare(
    "SELECT id, name, description FROM items" +
      (current ? " WHERE NOT EXISTS (SELECT 1 FROM item_topics t WHERE t.id = items.id)" : ""),
  ).all() as { id: string; name: string; description: string }[];
  if (current && items.length === 0) return;

  const topics = new Set(readGroups().flatMap((group) => group.topics.map((topic) => topic.id)));
  const labels = new Map(
    Object.entries(JSON.parse(text.toString("utf8")) as Record<string, string[]>)
      .map(([id, list]): [string, string[]] => [id, list.filter((topic) => topics.has(topic))])
      .filter(([, list]) => list.length > 0),
  );
  let guess: ReturnType<typeof classifier> | undefined;
  const rows = items.flatMap((item) => {
    const known = labels.get(item.id);
    if (known) return known.map((topic) => [topic, item.id]);
    guess ??= classifier(examples(conn, labels));
    return [[guess(item) ?? UNSURE, item.id]];
  });
  transaction(conn, () => {
    if (!current) conn.exec("DELETE FROM item_topics; DELETE FROM topic_source");
    // The item may be gone by now: another process can index at the same time.
    const insert = conn.prepare("INSERT OR IGNORE INTO item_topics (id, topic) SELECT id, ? FROM items WHERE id = ?");
    for (const [topic = "", id = ""] of rows) insert.run(topic, id);
    if (!current) conn.prepare("INSERT INTO topic_source (stamp) VALUES (?)").run(stamp);
  });
}

/** A label whose item is not in this catalog still teaches with the name at the end of its id. */
function examples(conn: DatabaseSync, labels: Map<string, string[]>) {
  const item = conn.prepare("SELECT name, description FROM items WHERE id = ?");
  return Array.from(labels, ([id, topics]) => {
    const { name, description } = item.get(id) ?? {};
    return { name: String(name ?? id.slice(id.lastIndexOf("/") + 1)), description: String(description ?? ""), topics };
  });
}
