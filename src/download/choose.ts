import { parseMarkdown } from "../packages/frontmatter/index.ts";
import { MAX_FILES, type RepoPlan } from "./settings.ts";
import type { Shared } from "./shared.ts";
import { baseName, compareText, decode, depth, digest, isLicenseFile, parentOf, slug } from "./text.ts";

const TEXT = new Set(
  (".md .mdx .txt .rst .json .jsonl .yaml .yml .toml .ini .cfg .csv .tsv .xml .html .css .scss .sql .graphql .proto " +
    ".py .sh .bash .zsh .ps1 .bat .cmd .js .mjs .cjs .ts .tsx .jsx .vue .svelte .rb .go .rs .java .kt .swift .php .cs " +
    ".c .h .cpp .hpp .lua .pl .r .tf .hcl .tmpl .tpl .j2 .template .example").split(" "),
);
// A repo that is itself one skill also holds unrelated files, so only these folders count there.
const ROOT_FOLDERS = new Set("references reference resources scripts templates assets examples rules docs".split(" "));

export interface Choice {
  /** Skill name and the path of its SKILL.md. */
  chosen: Map<string, string>;
  skipped: Record<string, number>;
  /** False when the target cut the list. */
  complete: boolean;
  /** Ids or content hashes of the skills left out because the bundle has them. */
  bundled: string[];
}

/** Pick one path per skill name. Every claimed content hash is also added to `claimed`. */
export function choose(
  job: RepoPlan, docs: Map<string, string>, blobs: Map<string, Buffer>, shared: Shared, claimed: Set<string>,
): Choice {
  const listed = job.skills && new Set(job.skills.map(slug));
  const chosen = new Map<string, string>();
  const skipped: Record<string, number> = {};
  const bundled: string[] = [];
  // Cut by the target, a repo that was complete could lose skills it already had.
  const whole = shared.again.has(job.repo.toLowerCase());
  const found = new Set<string>();
  const taken = new Set<string>();
  const seen = new Set<string>();
  // Copies for other tools live in dot folders and plugin folders: the shortest plain path is the original.
  const hidden = (path: string) => Number(path.split("/").some((part) => part.startsWith(".")));
  const order = [...docs.keys()].sort((a, b) => hidden(a) - hidden(b) || depth(a) - depth(b) || compareText(a, b));
  for (const path of order) {
    const oid = docs.get(path)!;
    const text = decode(blobs.get(oid));
    if (seen.has(oid) || !text) continue;
    seen.add(oid);
    const title = parseMarkdown(text).meta["name"];
    const names = [typeof title === "string" ? slug(title) : "", slug(baseName(parentOf(path)) || baseName(job.repo))];
    const name = names.find((n) => n && (!listed || listed.has(n)));
    if (!name || taken.has(name)) continue;
    found.add(name);
    const key = digest(text);
    const id = `${job.repo}/${name}`;
    const reason = shared.claim(key, id, whole);
    if (reason === "full") return { chosen, skipped, bundled, complete: false };
    taken.add(name);
    if (reason) {
      skipped[reason] = (skipped[reason] ?? 0) + 1;
      const held = [id.toLowerCase(), key].find((mark) => shared.bundled.has(mark));
      if (held) bundled.push(held);
      continue;
    }
    claimed.add(key);
    chosen.set(name, path);
  }
  const missing = listed ? [...listed].filter((name) => !found.has(name)).length : 0;
  if (missing > 0) skipped["not found"] = missing;
  return { chosen, skipped, bundled, complete: true };
}

function isWanted(name: string): boolean {
  const plain = name.replace(/^\.+/, "");
  const dot = plain.lastIndexOf(".");
  return (dot > 0 && TEXT.has(plain.slice(dot).toLowerCase())) || isLicenseFile(name);
}

/** Files of each chosen skill. A file belongs to the deepest skill folder above it. */
export function folderFiles(
  chosen: Map<string, string>, docs: Map<string, string>, files: Map<string, string>,
): Map<string, string[]> {
  const folders = new Set([...docs.keys()].map(parentOf));
  const owned = new Map<string, string[]>([...chosen.values()].map((path) => [parentOf(path), []]));
  for (const path of files.keys()) {
    const name = baseName(path);
    if (!isWanted(name)) continue;
    let folder = parentOf(path);
    while (folder && !folders.has(folder)) folder = parentOf(folder);
    const members = owned.get(folder);
    if (!members) continue;
    if (!folder) {
      const top = path.split("/")[0]!;
      if (top !== path ? !ROOT_FOLDERS.has(top) : !name.toLowerCase().endsWith(".md") && !isLicenseFile(name)) continue;
    }
    members.push(path);
  }
  const rank = (path: string) => (baseName(path) === "SKILL.md" ? 0 : isLicenseFile(baseName(path)) ? 1 : 2);
  return new Map([...chosen].map(([name, path]) => [
    name,
    owned.get(parentOf(path))!
      .sort((a, b) => rank(a) - rank(b) || depth(a) - depth(b) || compareText(a, b))
      .slice(0, MAX_FILES),
  ]));
}
