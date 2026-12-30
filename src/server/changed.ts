import { readFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { readManifest } from "../download/catalog.ts";
import { fileHash, fingerprint, hashFiles } from "../download/folder.ts";
import { bundledDir, downloadsDir } from "../paths.ts";
import type { Item } from "../types.ts";

/** Files of the item that differ from what useit recorded. Undefined when there is no record. */
export function changedFiles(item: Item): string[] | undefined {
  try {
    return item.origin === "bundled" ? inBundle(item) : inDownloads(item);
  } catch {
    return undefined;
  }
}

function inBundle(item: Item): string[] | undefined {
  const known = (JSON.parse(readFileSync(join(bundledDir(), "hashes.json"), "utf8")) as Record<string, unknown>)[item.id];
  if (typeof known !== "string") return undefined;
  return known === fingerprint(item.path, item.kind) ? [] : [item.kind === "skill" ? "files in its folder" : basename(item.path)];
}

function inDownloads(item: Item): string[] | undefined {
  const [repo = ""] = relative(downloadsDir(), item.path).split(sep);
  const root = join(downloadsDir(), repo);
  const manifest = readManifest(root);
  if (!manifest) return undefined;
  const posix = (path: string) => relative(root, path).split(sep).join("/");
  const inside = posix(dirname(item.path));
  const folder = inside && `${inside}/`;
  const belongs = (path: string) => (item.kind === "skill" ? path.startsWith(folder) : path === posix(item.path));
  const known = new Map(Object.entries(manifest.files).filter(([path]) => belongs(path)));
  if (!known.size) return undefined;
  const found = item.kind === "skill"
    ? new Map([...hashFiles(dirname(item.path))].map(([path, hash]) => [folder + path, hash]))
    : new Map([[posix(item.path), fileHash(item.path)]]);
  return [...new Set([...known.keys(), ...found.keys()])].filter((path) => known.get(path) !== found.get(path));
}
