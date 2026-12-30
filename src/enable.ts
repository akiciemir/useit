import {
  closeSync, copyFileSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { type Report, scan } from "./safety/index.ts";
import { get } from "./store/index.ts";
import type { Item, Kind } from "./types.ts";

export class EnableError extends Error {
  readonly code: "not-found" | "installed" | "missing" | "blocked" | "exists" | "copy-failed";

  constructor(code: EnableError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

export interface Candidate {
  item: Item;
  source: string;
  target: string;
  report: Report;
}

export function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

const sourceOf = (item: Item): string => (item.kind === "skill" ? dirname(item.path) : join(item.path));

/** Where a copy of the item goes, in Claude Code's own folder unless another one is given. */
export function targetOf(item: Item, base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")): string {
  return join(base, `${item.kind}s`, basename(sourceOf(item)));
}

/** Every check before a copy. The caller decides about a report with the risk "warn". */
export function prepare(conn: DatabaseSync, id: string, base?: string): Candidate {
  const item = get(conn, id);
  if (!item) throw new EnableError("not-found", `no catalog item has the id ${id}`);
  if (item.origin === "installed") throw new EnableError("installed", `${item.name} is already installed at ${item.path}`);
  const source = sourceOf(item);
  if (!existsSync(source)) throw new EnableError("missing", `${source} is missing, run \`useit index\``);
  const report = scan(source);
  if (report.risk === "blocked") throw new EnableError("blocked", `${id} is blocked by the safety scan: ${report.reasons.join("; ")}`);
  const target = targetOf(item, base);
  if (present(target)) throw new EnableError("exists", `${target} already exists, nothing was changed`);
  return { item, source, target, report };
}

// Links are recreated, never followed.
function copyTree(source: string, target: string): void {
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isSymbolicLink()) symlinkSync(readlinkSync(from), to, existsSync(from) && lstatSync(from).isDirectory() ? "dir" : "file");
    else if (entry.isDirectory()) {
      mkdirSync(to);
      copyTree(from, to);
    } else if (entry.isFile()) copyFileSync(from, to, constants.COPYFILE_EXCL);
    else throw new Error(`${from} is not a regular file`);
  }
}

// Creating the target claims it, so only a copy made here is ever removed.
function copyItem(source: string, target: string, kind: Kind): void {
  mkdirSync(dirname(target), { recursive: true });
  if (lstatSync(source).isSymbolicLink()) throw new Error(`${source} is a link`);
  if (kind === "skill") {
    mkdirSync(target);
    try {
      copyTree(source, target);
    } catch (error) {
      rmSync(target, { recursive: true, force: true });
      throw error;
    }
    return;
  }
  const data = readFileSync(source);
  const file = openSync(target, "wx");
  try {
    writeFileSync(file, data);
  } catch (error) {
    closeSync(file);
    rmSync(target, { force: true });
    throw error;
  }
  closeSync(file);
}

/** Copies exactly what the report is about: the source can change after its scan, a private copy does not. */
export function copy({ item, source, target, report }: Candidate): void {
  let folder: string | undefined;
  try {
    folder = mkdtempSync(join(tmpdir(), "useit-"));
    const staged = join(folder, basename(source));
    copyItem(source, staged, item.kind);
    const { reasons } = scan(staged);
    if (reasons.join("\n") !== report.reasons.join("\n")) throw new Error("the files changed after the safety scan, so try again");
    copyItem(staged, target, item.kind);
  } catch (error) {
    throw new EnableError("copy-failed", `the copy to ${target} failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try {
      if (folder) rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // The item is in its place, and the system cleans its temporary folder.
    }
  }
}
