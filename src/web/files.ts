import { readdirSync, readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { send } from "./http.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

/** URL prefix and folder. */
export type Folders = [prefix: string, folder: string][];

// Compiled code is always in dist/, also when the server runs from src/.
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));
export const FOLDERS: Folders = [["/", root("assets/web")], ["/client/", root("dist/web/client")]];

/**
 * The path of a request is only compared with the names of the files that exist, never used as a path: no spelling
 * of "..", no device name and no link can lead to another file.
 */
function find(folders: Folders, url: string): string | undefined {
  const wanted = url === "/" ? "/index.html" : url;
  for (const [prefix, folder] of folders) {
    let entries;
    try {
      entries = readdirSync(folder, { recursive: true, withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      if (wanted === prefix + relative(folder, path).replaceAll(sep, "/")) return path;
    }
  }
  return undefined;
}

/** False when there is no such file. */
export function sendFile(response: ServerResponse, folders: Folders, url: string): boolean {
  const path = find(folders, url);
  if (path === undefined) return false;
  send(response, 200, TYPES[extname(path)] ?? "application/octet-stream", readFileSync(path));
  return true;
}
