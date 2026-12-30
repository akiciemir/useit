// Turns accepted upstream files into bundled items.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { parseMarkdown } from "../packages/frontmatter/index.ts";
import { readItem } from "../parse.ts";
import { scan, type Report } from "../safety/index.ts";
import type { Item, Kind } from "../types.ts";
import type { Source } from "./git.ts";
import { ALLOWED } from "./licenses.ts";
import { AAS, type Lock } from "./lock.ts";
import { checkText, fnmatch, MAX_PATH, MAX_POPULAR_BYTES, MAX_SKILL_BYTES, pickFiles, safeName, sketch, Skip } from "./selection.ts";
import { folderTerms, repoTerms, type Given, type Terms } from "./terms.ts";
import { length } from "./text.ts";

export interface Credit { key: string[]; items: [Item, string][] }

export class Builder {
  readonly lock: Lock;
  readonly out: string;
  readonly items: [Item, Report][] = [];
  readonly skipped = new Map<string, string[]>();
  readonly credits = new Map<string, Credit>();
  private readonly paths = new Set<string>();
  private readonly sketches: [string, Set<number>][] = [];
  private readonly byGram = new Map<number, number[]>();
  private readonly installs = new Map<string, number>();
  private readonly terms = new Map<Source, Given>();

  constructor(lock: Lock, out: string) {
    this.lock = lock;
    this.out = out;
    for (const [repo, value] of Object.entries(lock.skills_sh)) {
      const installs = value.installs instanceof Map ? [...value.installs] : Object.entries(value.installs);
      for (const [name, count] of installs) this.installs.set(`${repo}/${name}`.toLowerCase(), count);
    }
  }

  skip(why: string, ...ids: string[]): void {
    const list = this.skipped.get(why) ?? [];
    list.push(...ids);
    this.skipped.set(why, list);
  }

  private duplicate(name: string, text: string): Set<number> | undefined {
    const mine = sketch(text);
    const shared = new Map<number, number>();
    for (const gram of mine) {
      for (const i of this.byGram.get(gram) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    }
    for (const [i, count] of shared) {
      const [otherName, other] = this.sketches[i]!;
      if (count / (mine.size + other.size - count) > 0.6
        || (otherName === name && count / Math.min(mine.size, other.size) > 0.5)) return undefined;
    }
    return mine;
  }

  add(kind: Kind, source: Source, rawName: string, files: Map<string, Buffer>, license: string, terms: Terms, note = ""): void {
    const name = safeName(rawName);
    const id = `${source.repo}/${name}`;
    const base = `${kind}s/${source.repo.replaceAll("/", "__")}`;
    const relative = kind === "skill" ? `${base}/${name}/SKILL.md` : `${base}/${name}.md`;
    let mine: Set<number>;
    let item: Item;
    let report: Report;
    try {
      for (const [pattern, why] of Object.entries(this.lock.exclude)) {
        if (fnmatch(id, pattern)) throw new Skip(`excluded by hand: ${why}`);
      }
      if (!ALLOWED.has(license)) throw new Skip("license");
      const main = files.get(kind === "skill" ? "SKILL.md" : `${name}.md`);
      if (!main) throw new Error(`${id}: main file missing`);
      const text = main.toString("utf8");
      checkText(text);
      const sample = this.duplicate(name, text);
      if (!sample) throw new Skip("duplicate");
      mine = sample;
      if (this.paths.has(relative.toLowerCase())) throw new Skip("duplicate");
      const root = join(this.out, kind === "skill" ? `${base}/${name}` : base);
      if ([...files.keys()].some((f) => length(`${base}/${name}/${f}`) > MAX_PATH)) throw new Skip("path not usable on Windows");
      for (const [file, data] of files) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), data);
      }
      const target = kind === "skill" ? root : join(this.out, relative);
      report = scan(target);
      const found = readItem(join(this.out, relative), kind, "bundled", {
        name, id, repo: source.repo, license, risk: report.risk,
        installs: kind === "skill" ? this.installs.get(id.toLowerCase()) ?? 0 : 0,
      });
      if (!found || report.risk === "blocked" || length(found.description) < 25) {
        rmSync(target, { recursive: true });
        throw new Skip(report.risk === "blocked" ? `blocked: ${report.reasons.join("; ")}` : "no description");
      }
      item = found;
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      this.skip(error.message, id);
      return;
    }
    item.path = relative;
    this.paths.add(relative.toLowerCase());
    for (const gram of mine) {
      const list = this.byGram.get(gram);
      if (list) list.push(this.sketches.length);
      else this.byGram.set(gram, [this.sketches.length]);
    }
    this.sketches.push([name, mine]);
    this.items.push([item, report]);
    const key = [source.repo, source.commit, license, ...terms];
    const id2 = JSON.stringify(key);
    const credit = this.credits.get(id2) ?? { key, items: [] };
    credit.items.push([item, note]);
    this.credits.set(id2, credit);
  }

  skill(source: Source, folder: string, name: string, given?: Given, note = ""): void {
    let files: Map<string, Buffer>;
    let license: string;
    let terms: Terms;
    try {
      files = pickFiles(source.read(source.folder(folder)), folder, source.repo === AAS ? MAX_SKILL_BYTES : MAX_POPULAR_BYTES);
      const main = files.get("SKILL.md");
      if (!main) throw new Skip("no SKILL.md");
      const { meta } = parseMarkdown(main.toString("utf8"));
      ({ license, terms } = folderTerms(folder, files, meta, given ?? this.repoLicense(source)));
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      this.skip(error.message, `${source.repo}/${safeName(name)}`);
      return;
    }
    this.add("skill", source, name, files, license, terms, note);
  }

  private repoLicense(source: Source): Given {
    let given = this.terms.get(source);
    if (!given) {
      given = repoTerms(source);
      this.terms.set(source, given);
    }
    return given;
  }

  agent(source: Source, path: string, taken: Set<string>): void {
    let name = posix.parse(path).name;
    if (taken.has(name)) name = `${path.split("/")[1]}-${name}`;
    const { license, terms } = this.repoLicense(source);
    const before = this.items.length;
    this.add("agent", source, name, new Map([[`${safeName(name)}.md`, source.file(path)]]), license, terms);
    if (this.items.length > before) taken.add(name);
  }
}
