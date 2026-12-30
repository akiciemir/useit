import { existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { indexAll } from "../local.ts";
import { dbPath } from "../paths.ts";
import { DatabaseSync } from "../sqlite.ts";
import type { Item, Origin } from "../types.ts";
import { columns, toItem } from "./search.ts";

export { list } from "./list.ts";
export { search } from "./search.ts";

const schema = `
CREATE TABLE IF NOT EXISTS items (
    rowid INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT NOT NULL,
    description TEXT NOT NULL, origin TEXT NOT NULL, path TEXT NOT NULL, repo TEXT NOT NULL,
    license TEXT NOT NULL, risk TEXT NOT NULL, installs INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS items_origin ON items(origin);
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(name, description, content='items',
    content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN
    INSERT INTO items_fts(rowid, name, description) VALUES (new.rowid, new.name, new.description); END;
CREATE TRIGGER IF NOT EXISTS items_ad AFTER DELETE ON items BEGIN
    INSERT INTO items_fts(items_fts, rowid, name, description)
    VALUES ('delete', old.rowid, old.name, old.description); END;
CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE OF name, description ON items
    WHEN old.name IS NOT new.name OR old.description IS NOT new.description BEGIN
    INSERT INTO items_fts(items_fts, rowid, name, description)
    VALUES ('delete', old.rowid, old.name, old.description);
    INSERT INTO items_fts(rowid, name, description) VALUES (new.rowid, new.name, new.description); END;
CREATE TABLE IF NOT EXISTS item_topics (id TEXT NOT NULL, topic TEXT NOT NULL, PRIMARY KEY (id, topic)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS topic_source (stamp TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS item_topics_ad AFTER DELETE ON items BEGIN
    DELETE FROM item_topics WHERE id = old.id; END;
CREATE TRIGGER IF NOT EXISTS item_topics_au AFTER UPDATE OF name, description ON items
    WHEN old.name IS NOT new.name OR old.description IS NOT new.description BEGIN
    DELETE FROM item_topics WHERE id = old.id; END;
PRAGMA user_version = 2;
`;
const upsertSql =
  `INSERT INTO items (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ` +
  `ON CONFLICT(id) DO UPDATE SET ${columns.slice(1).map((c) => `${c} = excluded.${c}`).join(", ")}`;

const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;
const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

export class CatalogInUse extends Error {
  override name = "CatalogInUse";
}

/** The SQLite result code without its extended part, 0 for any other error. */
function resultCode(error: unknown): number {
  return error instanceof Error && "errcode" in error && typeof error.errcode === "number" ? error.errcode & 0xff : 0;
}

export function isCorrupt(error: unknown): boolean {
  const code = resultCode(error);
  return code === SQLITE_CORRUPT || code === SQLITE_NOTADB;
}

export function isBusy(error: unknown): boolean {
  const code = resultCode(error);
  return code === SQLITE_BUSY || code === SQLITE_LOCKED;
}

/** Open the catalog. A corrupt one is moved to catalog.db.corrupt and rebuilt from disk. */
export function connect(): DatabaseSync {
  const lockPath = join(dirname(dbPath()), "catalog.lock");
  const healthy = openUnlessCorrupt();
  if (healthy) {
    // Another process may still be filling the catalog it has just replaced.
    if (existsSync(lockPath)) waitForRebuild(lockPath);
    return healthy;
  }
  // The lock file lets one process rebuild while the others wait and then find a good catalog.
  const lock = takeLock(lockPath, 120_000);
  try {
    const rebuilt = openUnlessCorrupt();
    if (rebuilt) return rebuilt;
    setAside();
    const conn = open();
    indexAll(conn);
    return conn;
  } finally {
    lock.close();
  }
}

function takeLock(path: string, timeout: number): DatabaseSync {
  const lock = new DatabaseSync(path);
  try {
    lock.exec(`PRAGMA busy_timeout = ${timeout}`);
    lock.exec("BEGIN EXCLUSIVE");
    return lock;
  } catch (error) {
    lock.close();
    throw error;
  }
}

function waitForRebuild(lockPath: string): void {
  try {
    takeLock(lockPath, 10_000).close();
  } catch {
    // A stuck rebuild must not block a catalog that is usable.
  }
}

function openUnlessCorrupt(): DatabaseSync | undefined {
  try {
    return open();
  } catch (error) {
    if (isCorrupt(error)) return undefined;
    throw error;
  }
}

function setAside(): void {
  const path = dbPath();
  // The database goes last: a new one must never meet the old -wal file.
  for (const suffix of ["-wal", "-shm", ""]) {
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(path + suffix, `${path}.corrupt${suffix}`);
        break;
      } catch (error) {
        const code = error instanceof Error && "code" in error ? error.code : undefined;
        if (code === "ENOENT") break;
        // Windows, while another process still has it open
        if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw error;
        if (attempt === 49) {
          throw new CatalogInUse(
            "The useit catalog is damaged and another program has it open. " +
              "Close other sessions that use useit, then try again.",
          );
        }
        sleep(100);
      }
    }
  }
}

function open(): DatabaseSync {
  const path = dbPath();
  mkdirSync(dirname(path), { recursive: true });
  const conn = new DatabaseSync(path);
  try {
    conn.exec("PRAGMA busy_timeout = 10000");
    prepareSchema(conn);
    conn.exec("PRAGMA synchronous = NORMAL");
    const problem = pragma(conn, "quick_check(1)");
    if (problem === undefined) throw new Error("The useit catalog could not be checked.");
    if (problem !== "ok") throw Object.assign(new Error(String(problem)), { errcode: SQLITE_CORRUPT });
    return conn;
  } catch (error) {
    conn.close();
    throw error;
  }
}

function pragma(conn: DatabaseSync, name: string): unknown {
  return Object.values(conn.prepare(`PRAGMA ${name}`).get() ?? {})[0];
}

function prepareSchema(conn: DatabaseSync): void {
  // Switching a new file to WAL can fail with "locked" without waiting for the busy timeout.
  // When SQLite did wait, 50 attempts would add up to minutes.
  const deadline = Date.now() + 10_000;
  for (let attempt = 0; ; attempt++) {
    try {
      if (pragma(conn, "journal_mode") !== "wal") conn.exec("PRAGMA journal_mode = WAL");
      if (Number(pragma(conn, "user_version")) < 2) {
        conn.exec(`BEGIN IMMEDIATE;${schema}COMMIT;`);
      }
      return;
    } catch (error) {
      rollback(conn);
      if (isCorrupt(error) || resultCode(error) === 0 || attempt === 49 || Date.now() > deadline) throw error;
      sleep(50);
    }
  }
}

/** SQLite ends some transactions itself, so there may be nothing to roll back. */
function rollback(conn: DatabaseSync): void {
  try {
    conn.exec("ROLLBACK");
  } catch {
    // no open transaction
  }
}

function sleep(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function runAll(conn: DatabaseSync, sql: string, rows: (string | number)[][]): void {
  if (rows.length === 0) return;
  const statement = conn.prepare(sql);
  transaction(conn, () => {
    for (const row of rows) statement.run(...row);
  });
}

export function transaction(conn: DatabaseSync, work: () => void): void {
  conn.exec("BEGIN IMMEDIATE");
  try {
    work();
    conn.exec("COMMIT");
  } catch (error) {
    rollback(conn);
    throw error;
  }
}

export function upsert(conn: DatabaseSync, items: Iterable<Item>): number {
  const rows = Array.from(items, (item) => columns.map((column) => item[column]));
  runAll(conn, upsertSql, rows);
  return rows.length;
}

export function prune(conn: DatabaseSync, origin: Origin, keepIds: Iterable<string>): number {
  const keep = new Set(keepIds);
  const stale = conn.prepare("SELECT id FROM items WHERE origin = ?").all(origin)
    .map((row) => String(row.id)).filter((id) => !keep.has(id));
  runAll(conn, "DELETE FROM items WHERE id = ?", stale.map((id) => [id]));
  return stale.length;
}

export function get(conn: DatabaseSync, id: string): Item | undefined {
  const row = conn.prepare(`SELECT ${columns.join(", ")} FROM items WHERE id = ? AND risk != 'blocked'`).get(id);
  return row && toItem(row);
}

export function stats(conn: DatabaseSync): {
  total: number;
  by_origin: Record<string, number>;
  by_kind: Record<string, number>;
  by_risk: Record<string, number>;
} {
  const count = (column: "origin" | "kind" | "risk"): Record<string, number> =>
    Object.fromEntries(
      conn.prepare(`SELECT ${column} AS value, count(*) AS amount FROM items GROUP BY ${column} ORDER BY 1`).all()
        .map((row) => [String(row.value), Number(row.amount)]),
    );
  return {
    total: Number(conn.prepare("SELECT count(*) AS amount FROM items").get()?.amount),
    by_origin: count("origin"),
    by_kind: count("kind"),
    by_risk: count("risk"),
  };
}
