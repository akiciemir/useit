import { lstatSync } from "node:fs";
import { basename, dirname, extname, relative, sep } from "node:path";
import { MAX_FILE_BYTES } from "../parse.ts";
import type { Risk } from "../types.ts";
import { decode, hasUtf16Mark, isUtf8 } from "./decoding.ts";
import { isLink, listFiles, MAX_FILES, readStart } from "./files.ts";
import { scanText } from "./match.ts";

export interface Report {
  risk: Risk;
  reasons: string[];
}

const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_REASONS = 20;
const PROGRAMS = new Set(".exe .dll .so .dylib .msi .scr .com .jar .bin .apk .pyc .node .wasm".split(" "));
const PRIMARY = new Set(".md .mdx .txt .sh .bash .zsh .ps1 .bat .cmd .py .js .mjs .cjs .ts".split(" "));

// The reasons keep the error names that reports in existing catalogs use.
const ERROR_NAMES: Record<string, string> = {
  ENOENT: "FileNotFoundError", EACCES: "PermissionError", EPERM: "PermissionError", ENOTDIR: "NotADirectoryError",
  EISDIR: "IsADirectoryError", ERR_INVALID_ARG_VALUE: "ValueError", RangeError: "ValueError",
};

// Leading dots belong to the name: "..md" has no suffix.
const suffixOf = (path: string) => extname(basename(path).replace(/^\.+/, "_")).toLowerCase();

function sorted(files: string[]): string[] {
  const keyed = files.map((file) => ({
    file,
    rank: (basename(file).toLowerCase() === "skill.md" ? 0 : 2) + (PRIMARY.has(suffixOf(file)) ? 0 : 1),
    bytes: Buffer.from(file),
  }));
  return keyed.sort((a, b) => a.rank - b.rank || Buffer.compare(a.bytes, b.bytes)).map(({ file }) => file);
}

function findings(data: Buffer, suffix: string): [risk: Risk, line: number, label: string][] {
  const loose = !isUtf8(data) && !PRIMARY.has(suffix);
  return decode(data).flatMap((text) => scanText(text, suffix === ".md" || suffix === ".mdx", loose));
}

/** Rates text that is already in memory. A file can change between two reads, so scan what you hand on. */
export function scanData(name: string, data: Buffer): Report {
  const found = findings(data, suffixOf(name)).sort((a, b) => Number(b[0] === "blocked") - Number(a[0] === "blocked"));
  return { risk: found[0]?.[0] ?? "safe", reasons: [...new Set(found.map(([, line, label]) => `${basename(name)}:${line}: ${label}`))].slice(0, MAX_REASONS) };
}

function scanPath(path: string): Report {
  const info = lstatSync(path);
  if (isLink(path, info)) return { risk: "blocked", reasons: [`${basename(path)}:1: is a link, so it was not scanned`] };
  const isFolder = info.isDirectory();
  const listed = isFolder ? listFiles(path) : { files: [path], links: [], complete: true };
  const root = isFolder ? path : dirname(path);
  const files = sorted(listed.files);
  const [firstFile] = files;
  if (firstFile === undefined) return { risk: "blocked", reasons: [`${basename(path)}:1: has no files to scan`] };

  const found: [risk: Risk, file: string, line: number, label: string][] = [];
  const warn = (file: string, label: string) => found.push(["warn", file, 1, label]);
  for (const link of listed.links.slice(0, 5)) warn(link, "is a link and was not followed");
  let { complete } = listed;
  let total = 0;
  let scanned = 0;
  for (const file of files) {
    const suffix = suffixOf(file);
    if (PROGRAMS.has(suffix)) warn(file, "is a compiled program that cannot be checked");
    if (scanned >= MAX_FILES || total >= MAX_TOTAL_BYTES) {
      complete = false;
      break;
    }
    let data = readStart(file, MAX_FILE_BYTES + 1, (head) => head.includes(0) && !PRIMARY.has(suffix) && !hasUtf16Mark(head));
    if (!data) {
      warn(file, "is a binary file that was not scanned");
      continue;
    }
    scanned += 1;
    total += data.length;
    if (data.length > MAX_FILE_BYTES) {
      warn(file, `is large, only the first ${MAX_FILE_BYTES / 1000} KB were scanned`);
      data = data.subarray(0, MAX_FILE_BYTES);
    }
    const plain = isUtf8(data);
    if (!plain) warn(file, "is not plain UTF-8 text, so programs may read it differently");
    for (const [risk, line, label] of findings(data, suffix)) found.push([risk, file, line, label]);
  }
  if (!complete) warn(firstFile, "belongs to a folder too big to scan in full");
  found.sort((a, b) => Number(b[0] === "blocked") - Number(a[0] === "blocked"));
  // File names are untrusted too, and callers print the reasons.
  const reasons = new Set(found.map(([, file, line, label]) => {
    const name = relative(root, file).replaceAll(sep, "/").replace(/(?! )[\p{C}\p{Z}]/gu, "?");
    return `${name}:${line}: ${label}`;
  }));
  return { risk: found[0]?.[0] ?? "safe", reasons: [...reasons].slice(0, MAX_REASONS) };
}

/**
 * Rate a skill folder or one .md file "safe", "warn" or "blocked".
 *
 * Links are never followed: pass a resolved path to scan an installed skill that is a link.
 * Anything that cannot be read is "blocked", because nobody checked it.
 */
export function scan(path: string): Report {
  try {
    return scanPath(path);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    const type = error instanceof Error ? error.name : "Error";
    const name = ERROR_NAMES[code || type] ?? (code ? "OSError" : type);
    return { risk: "blocked", reasons: [`${basename(path)}:1: could not be scanned (${name})`] };
  }
}
