import type { Kind } from "../types.ts";
import { fixed, numberOption, out, type Values } from "./io.ts";

export async function runIndex(): Promise<number> {
  const store = await import("../store/index.ts");
  const local = await import("../local.ts");
  const catalog = await import("../download/catalog.ts");
  const { syncCategories } = await import("../categories/sync.ts");
  const conn = store.connect();
  try {
    const installed = local.indexLocal(conn);
    const bundled = local.indexBundled(conn);
    out(`Indexed ${installed} installed, ${bundled} bundled and ${catalog.indexDownloaded(conn)} downloaded items.`);
    syncCategories(conn);
  } finally {
    conn.close();
  }
  return 0;
}

export async function runSearch(values: Values, words: string[]): Promise<number> {
  const store = await import("../store/index.ts");
  const { syncCategories } = await import("../categories/sync.ts");
  const { findGroup, topicsOf } = await import("../categories/index.ts");
  const category = typeof values.category === "string" ? values.category : undefined;
  if (category !== undefined) findGroup(category);
  const conn = store.connect();
  let found;
  try {
    if (category !== undefined) syncCategories(conn);
    const kind = typeof values.kind === "string" ? (values.kind as Kind) : undefined;
    found = store.search(conn, words.join(" "), numberOption(values.limit, 8), kind, category)
      .map(([item, score]) => ({ item, score, topics: topicsOf(conn, item.id) }));
  } finally {
    conn.close();
  }
  for (const { item, score, topics } of found) {
    const warning = item.risk === "warn" ? "  [safety warning]" : "";
    const description = Array.from(item.description).slice(0, 160).join("");
    out(`${fixed(score, 2)}  ${item.kind}  ${item.id}${topics && `  (${topics})`}${warning}\n      ${description}`);
  }
  if (found.length === 0) out("No match. Run `useit index` first if the catalog is empty.");
  return 0;
}

export async function runCategories(words: string[]): Promise<number> {
  const store = await import("../store/index.ts");
  const { syncCategories } = await import("../categories/sync.ts");
  const { countCategories, findGroup, readGroups } = await import("../categories/index.ts");
  const entries = words[0] === undefined ? readGroups() : findGroup(words[0]).topics;
  const conn = store.connect();
  let counts: Map<string, number>;
  try {
    syncCategories(conn);
    counts = countCategories(conn);
  } finally {
    conn.close();
  }
  const width = Math.max(...entries.map(({ id }) => id.length));
  for (const { id, en, tr } of entries) {
    out(`${String(counts.get(id) ?? 0).padStart(6)}  ${id.padEnd(width)}  ${en} / ${tr}`);
  }
  return 0;
}

export async function runStatus(): Promise<number> {
  const store = await import("../store/index.ts");
  const paths = await import("../paths.ts");
  const conn = store.connect();
  let stats;
  try {
    stats = store.stats(conn);
  } finally {
    conn.close();
  }
  out(`Catalog: ${paths.dbPath()}\nItems: ${stats.total}`);
  for (const group of ["by_origin", "by_kind", "by_risk"] as const) {
    out(`${group.slice(3)}: ` + Object.entries(stats[group]).map(([name, count]) => `${name} ${count}`).join(", "));
  }
  return 0;
}
