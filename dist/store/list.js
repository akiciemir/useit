import { columns, toItem, where } from "./search.js";
/** One page of the visible items, the most installed first. */
export function list(conn, filter, limit, offset) {
    const { sql, values } = where(filter);
    const total = Number(conn.prepare(`SELECT count(*) AS amount FROM items WHERE ${sql}`).get(...values)?.["amount"]);
    // Sorted without the long columns, which makes the sort several times faster.
    const items = conn.prepare(`SELECT ${columns.join(", ")} FROM items JOIN (SELECT rowid AS row FROM items WHERE ${sql} ` +
        "ORDER BY installs DESC, name COLLATE NOCASE, id LIMIT ? OFFSET ?) ON items.rowid = row " +
        "ORDER BY installs DESC, name COLLATE NOCASE, id").all(...values, limit, offset).map(toItem);
    return { total, items };
}
