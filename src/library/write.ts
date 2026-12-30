import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compare } from "../bundle/text.ts";
import { readGroups, type Group } from "../categories/index.ts";
import { categoryDir } from "../paths.ts";
import { notices } from "./notices.ts";
import { escapeMarkdown, plain, urlPath } from "./text.ts";
import { groupBy, slot, sourceUrl, type Entry } from "./types.ts";

const GENERATED = ["skills", "index", "notices"];
const MARKER = ".useit-library";
const MARKER_TEXT = `useit deletes and rebuilds these folders: ${GENERATED.join(", ")}\n`;
const noticeFile = (repo: string): string => `notices/${repo.replaceAll("/", "__")}.txt`;
const groupOf = (entry: Entry): string => entry.topics[0]!.split("/")[0]!;
const table = (head: string[], rows: string[][]): string =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

/** Refuses every folder but an empty one or an earlier library, because the generated folders are deleted first. */
export function claim(out: string): void {
  mkdirSync(out, { recursive: true });
  const marker = join(out, MARKER);
  if (existsSync(marker) && lstatSync(marker).isFile() && readFileSync(marker, "utf8") === MARKER_TEXT) return;
  if (readdirSync(out).length) throw new Error(`${out} is neither empty nor a useit library (no ${MARKER} file), so it is left alone`);
  writeFileSync(marker, MARKER_TEXT);
}

export function writeLibrary(out: string, entries: Entry[]): void {
  claim(out);
  for (const name of GENERATED) rmSync(join(out, name), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  const save = (path: string, text: string): void => {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), text);
  };
  copyFileSync(join(categoryDir(), "categories.json"), join(out, "categories.json"));

  const copied = entries.filter((entry) => !entry.reason);
  for (const entry of copied) {
    for (const [path, from] of entry.files) {
      const to = join(out, slot(entry), path);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
  }
  for (const [repo, list] of groupBy(copied, (entry) => entry.item.repo)) save(noticeFile(repo), notices(repo, list));

  const byGroup = groupBy(entries, groupOf);
  const groups = readGroups().filter((group) => byGroup.has(group.id));
  for (const group of groups) {
    const list = byGroup.get(group.id)!;
    save(`index/${group.id}.jsonl`, list.map((entry) => `${JSON.stringify(line(entry))}\n`).join(""));
    save(`skills/${group.id}/README.md`, groupPage(group, list));
  }
  const rows = groups.map((group) => {
    const list = byGroup.get(group.id)!;
    return [`[${group.en}](${group.id}/README.md)`, group.tr, String(list.length), String(list.filter((entry) => !entry.reason).length)];
  });
  const total = ["**Total**", "**Toplam**", String(entries.length), String(copied.length)];
  save("skills/README.md", `# Skills by group / Alanlara göre skill'ler\n\n${table(["Group", "Alan", "Listed", "With files"], [...rows, total])}\n`);
}

function line(entry: Entry): Record<string, unknown> {
  const { item, topics, reason, warnings, given } = entry;
  return {
    id: item.id, name: plain(item.name), topics, license: given?.license ?? (plain(item.license, 80) || "none stated"),
    risk: item.risk, source: sourceUrl(entry, urlPath), files: !reason,
    ...(reason ? { reason } : { path: slot(entry) }), ...(warnings.length ? { warnings: warnings.map((x) => plain(x, 300)) } : {}),
  };
}

function groupPage(group: Group, list: Entry[]): string {
  const names = new Map(readGroups().flatMap((g) => g.topics).map((topic) => [topic.id, `${topic.en} / ${topic.tr}`]));
  const order = new Map(group.topics.map((topic, i) => [topic.id, i]));
  const rows = [...list]
    .sort((a, b) => order.get(a.topics[0]!)! - order.get(b.topics[0]!)! || compare(a.item.id, b.item.id))
    .map((entry) => {
      const { item, topics, reason, warnings } = entry;
      const name = escapeMarkdown(item.name, 80);
      const license = entry.given?.license ?? escapeMarkdown(item.license || "none stated", 60);
      const notes = [reason && `not included: ${reason}`, warnings[0] && `check first: ${warnings[0]}`].filter(Boolean).join("; ");
      return [
        reason ? name : `[${name}](${slot(entry).slice(`skills/${group.id}/`.length)}/SKILL.md)`,
        escapeMarkdown(item.description), topics.map((topic) => names.get(topic) ?? topic).join("; "),
        reason ? license : `[${license}](../../${noticeFile(item.repo)})`,
        `[${escapeMarkdown(item.repo)}](${sourceUrl(entry, urlPath)})`, escapeMarkdown(notes, 200),
      ];
    });
  return `# ${group.en} / ${group.tr}\n\n`
    + `${list.length} skills, ${list.filter((entry) => !entry.reason).length} of them with files. `
    + "The texts in the table come from the authors of the skills. A skill without a link is only listed here.\n\n"
    + `${table(["Skill", "Description", "Topic / Konu", "License", "Source", "Notes"], rows)}\n`;
}

/** Files on disk that differ from what was written, for example because a virus scanner took them. */
export function lost(out: string, entries: Entry[]): string[] {
  const present = new Set(readdirSync(join(out, "skills"), { recursive: true, encoding: "utf8" }).map((path) => `skills/${path.replaceAll("\\", "/")}`));
  return entries.filter((entry) => !entry.reason)
    .flatMap((entry) => [...entry.files.keys()].map((path) => `${slot(entry)}/${path}`)).filter((path) => !present.has(path));
}
