// Finds a downloaded skill in its repository and the license that applies there.
import { hash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import { head, parallel, type Source } from "../bundle/git.ts";
import { ALLOWED, classify, LICENSE_FILE } from "../bundle/licenses.ts";
import { AAS, dumps, githubFile, type AasEntry, type LicenseFile } from "../bundle/lock.ts";
import { upstream } from "../bundle/sources.ts";
import { aasTerms, repoTerms, type Given, type Terms } from "../bundle/terms.ts";
import { compare, sorted } from "../bundle/text.ts";

const parent = (path: string): string => (path.includes("/") ? posix.dirname(path) : "");
const blobId = (data: Buffer): string => hash("sha1", Buffer.concat([Buffer.from(`blob ${data.length}\0`), data]), "hex");

export class Origin {
  readonly source: Source;
  readonly entries = new Map<string, AasEntry>();
  private readonly mains = new Map<string, string[]>();
  private readonly licensed = new Map<string, string[]>();
  private readonly known = new Map<string, Given>();
  private readonly texts: ReadonlyMap<string, Terms>;

  constructor(source: Source, texts: ReadonlyMap<string, Terms>) {
    this.source = source;
    this.texts = texts;
    for (const [path, sha] of source.tree) {
      const folder = parent(path);
      if (posix.basename(path) === "SKILL.md") this.mains.set(sha, [...(this.mains.get(sha) ?? []), folder]);
      if (LICENSE_FILE.test(posix.basename(path))) this.licensed.set(folder, [...(this.licensed.get(folder) ?? []), path]);
    }
    if (source.repo === AAS) for (const entry of readEntries(source)) this.entries.set(entry.path, entry);
  }

  /** The folder with the same SKILL.md; of several copies, the one that also has the other files. */
  locate(name: string, files: Map<string, Buffer>): string | undefined {
    const ids = [...files].map(([path, data]) => [path, blobId(data)] as const);
    const main = ids.find(([path]) => path === "SKILL.md");
    const missing = (folder: string) => ids.filter(([path, id]) => this.source.tree.get(posix.join(folder, path)) !== id).length;
    return (main ? this.mains.get(main[1]) ?? [] : [])
      .map((folder) => ({ folder, rank: [Number(this.entries.size > 0 && !this.entries.has(folder)), missing(folder), Number(posix.basename(folder) !== name), folder.length] }))
      .sort((a, b) => a.rank.reduce((order, value, i) => order || value - b.rank[i]!, 0) || compare(a.folder, b.folder))[0]?.folder;
  }

  /** The license for a folder without its own one: the closest license file above it. */
  given(folder: string): Given | undefined {
    if (this.source.repo === AAS) {
      const entry = this.entries.get(folder);
      return entry && aasTerms(entry, this.texts);
    }
    let above = parent(folder);
    while (above && !this.licensed.has(above)) above = parent(above);
    let given = this.known.get(above);
    if (!given) {
      given = repoTerms(this.source, above);
      if (above && !given.terms[2]) given.terms[2] = repoTerms(this.source).terms[2];
      // A translation such as LICENSE.zh-CN.md grants nothing of its own.
      const paths = (this.licensed.get(above) ?? []).filter((path) => !/\.[a-z]{2}(-[a-z]{2,4})?\.(md|txt)$/i.test(path));
      if (paths.length > 1) this.combine(given, paths.sort(compare));
      this.known.set(above, given);
    }
    return given;
  }

  /** Several license files: LICENSE-CONTENT covers the texts, a plain LICENSE then only the code. All of them go into the notices. */
  private combine(given: Given, paths: string[]): void {
    const texts = new Map([...this.source.read(paths)].map(([path, data]) => [path, data.toString("utf8")]));
    const main = paths.find((path) => /content/i.test(posix.basename(path))) ?? given.terms[0];
    const others = paths.filter((path) => path !== main).map((path) => `${posix.basename(path)}:\n\n${texts.get(path)!.trim()}`);
    given.license = [...texts.values()].every((text) => ALLOWED.has(classify(text))) ? classify(texts.get(main)!) : "";
    given.terms = [main, texts.get(main)!, [given.terms[2], ...others].filter(Boolean).join("\n\n")];
  }
}

function readEntries(source: Source): AasEntry[] {
  return JSON.parse(source.file("skills_index.json").toString("utf8")) as AasEntry[];
}

/** The license texts the collection points to. New ones are pinned in the lock, so a second run reads the same. */
export async function collectionTexts(source: Source, work: string, lockFile: string): Promise<Map<string, Terms>> {
  const lock = (existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : {}) as Record<string, LicenseFile>;
  const places = new Map(readEntries(source).flatMap((entry) => {
    const place = githubFile(entry.license_source);
    return place ? [[place.join("/"), place] as const] : [];
  }));
  const fresh = [...places].filter(([key]) => !lock[key]);
  const commits = await parallel(([, [repo, ref]]) => head(repo, ref), fresh, 4);
  fresh.forEach(([key, [repo, , path]], i) => (lock[key] = { repo, commit: commits[i]!, path }));
  writeFileSync(lockFile, `${dumps(new Map(sorted(Object.keys(lock)).map((key) => [key, lock[key]])))}\n`);
  const found = [...places.keys()].filter((key) => lock[key]!.commit);
  const texts = await parallel((key) => upstream(work, lock[key]!), found, 4);
  return new Map(found.map((key, i) => [key, texts[i]!]));
}

/** License files of parts inside a skill, such as assets/Three-LICENSE.txt. */
export function partLicenses(files: Map<string, Buffer>): string[] {
  return [...files].filter(([path]) => !LICENSE_FILE.test(path) && /(^|[-_.])(licen[cs]es?|copying)([-_.][^/]*)?$/i.test(posix.basename(path))
    && /^(\.txt|\.md|)$/i.test(/\.[a-z]+$/i.exec(posix.basename(path))?.[0] ?? "")).map(([, data]) => data.toString("utf8"));
}
