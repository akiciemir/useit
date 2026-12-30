import { readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { parseMarkdown, SPACE, trim } from "./packages/frontmatter/index.ts";
import type { Item, Kind, Origin } from "./types.ts";

export const MAX_FILE_BYTES = 1_000_000;
const MAX_DESCRIPTION = 1500;
const MAX_NAME = 100;
const MAX_LICENSE = 100;

const UNPRINTABLE_OR_SPACE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Zs}]+/gu;
const BLANK_LINE = new RegExp(`\\n${SPACE}*\\n`);
// The line breaks of Python's str.splitlines().
const LINE_BREAK = /\r\n|[\n\v\f\r\x1c-\x1e\x85\u2028\u2029]/;
const NOT_PROSE = new RegExp(`^${SPACE}*(?:#|<|!\\[|\`\`\`|---|\\|)`);

/** Cuts by code points, so a surrogate pair is never split. */
function cut(text: string, limit: number): string {
  return Array.from(text.slice(0, limit * 2)).slice(0, limit).join("");
}

/** One line without control characters: these fields are printed next to text of our own. */
function clean(value: unknown, limit: number = MAX_DESCRIPTION): string {
  const text = cut(Array.isArray(value) ? value.join(", ") : String(value || ""), limit * 4);
  return trim(cut(trim(text.replace(UNPRINTABLE_OR_SPACE, " ")), limit));
}

function firstParagraph(body: string): string {
  for (const block of body.split(BLANK_LINE)) {
    const kept = block.split(LINE_BREAK).filter((x) => !NOT_PROSE.test(x)).map((x) => trim(x));
    if (kept.some(Boolean)) return kept.join(" ");
  }
  return "";
}

export function readItem(path: string, kind: Kind, origin: Origin, extra: Partial<Item> = {}): Item | undefined {
  const full = resolve(path);
  let text: string;
  try {
    if (statSync(full).size > MAX_FILE_BYTES) return undefined;
    text = readFileSync(full, "utf8");
  } catch {
    return undefined;
  }
  const { meta, body } = parseMarkdown(text);
  const fallback = basename(full).toLowerCase() === "skill.md" ? basename(dirname(full)) : basename(full, extname(full));
  const name = clean(extra.name || meta["name"], MAX_NAME) || clean(fallback, MAX_NAME);
  const description = clean(meta["description"]) || clean(firstParagraph(body));
  if (!name || !description || !trim(body)) return undefined;
  const repo = extra.repo ?? "";
  return {
    id: extra.id ?? (origin === "installed" ? `installed/${name}` : `${repo || origin}/${name}`),
    kind,
    name,
    description,
    origin,
    path: full,
    repo,
    license: clean(extra.license || meta["license"], MAX_LICENSE),
    risk: extra.risk ?? "safe",
    installs: extra.installs ?? 0,
  };
}
