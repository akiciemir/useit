// Walks every pinned source in a fixed order; the order decides which duplicate wins.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseMarkdown } from "../packages/frontmatter/index.ts";
import type { Builder } from "./builder.ts";
import { parallel, raw, Source } from "./git.ts";
import { AAS, aasCandidates, githubFile, OMC, WSH, type AasEntry, type LicenseFile } from "./lock.ts";
import { safeName } from "./selection.ts";
import { aasTerms, sameOrigin, type Given, type Terms } from "./terms.ts";
import { compare, length, sorted } from "./text.ts";

const OMC_BOUND = /\.omc(?![\p{L}\p{N}_])|oh-my-claudecode|(?<![\p{L}\p{N}_])omc(?![\p{L}\p{N}_])|getOmcRoot/iu;
const OMC_MARKER = /<!-- omc-native-guidance[^>]*-->/g;
const OMC_USABLE = new Set(["agent-doc-discipline", "principles", "remember", "trace", "visual-verdict"]);

const matching = (source: Source, pattern: RegExp): string[] => sorted(source.tree.keys()).filter((p) => pattern.test(p));
const folderOf = (main: string): string => main.slice(0, -"/SKILL.md".length);

export async function build(builder: Builder, work: string): Promise<void> {
  const { lock } = builder;
  const first = new Map<string, Source>();
  for (const [repo, commit] of Object.entries(lock.sources)) first.set(repo, await Source.open(work, repo, commit));
  const others = Object.entries(lock.skills_sh).filter(([repo]) => !(repo in lock.sources));
  const opened = await parallel(([repo, value]) => Source.open(work, repo, value.commit), others, 3);
  opened.forEach((source, i) => {
    const { installs } = others[i]![1];
    fromSkillsSh(builder, source, installs instanceof Map ? [...installs.keys()] : Object.keys(installs));
  });
  for (const [repo, agents] of [[WSH, /^plugins\/[^/]+\/agents\/[^/]+\.md(?=\n?$)/], [OMC, /^agents\/[^/]+\.md(?=\n?$)/]] as const) {
    const source = first.get(repo)!;
    const taken = new Set<string>();
    const found = matching(source, agents);
    source.read(found);
    for (const path of found) builder.agent(source, path, taken);
  }
  const wsh = first.get(WSH)!;
  const mains = matching(wsh, /^plugins\/[^/]+\/skills\/[^/]+\/SKILL\.md(?=\n?$)/);
  wsh.read(mains.flatMap((p) => wsh.folder(folderOf(p))));
  for (const path of mains) builder.skill(wsh, folderOf(path), path.split("/").at(-2)!);
  const omc = first.get(OMC)!;
  for (const [path, data] of omc.read(matching(omc, /^skills\/[^/]+\/SKILL\.md(?=\n?$)/))) {
    const name = path.split("/")[1]!;
    if (!OMC_USABLE.has(name) && OMC_BOUND.test(data.toString("utf8").replace(OMC_MARKER, ""))) {
      builder.skip("bound to its plugin or to files outside its folder", `${OMC}/${name}`);
    } else builder.skill(omc, folderOf(path), name);
  }
  await fromAas(builder, first.get(AAS)!, work);
}

function fromSkillsSh(builder: Builder, source: Source, installs: string[]): void {
  const mains = [...source.tree.keys()].filter((p) => p.endsWith("/SKILL.md"));
  const byName = new Map<string, string>();
  const order = [...source.read(mains)].sort(([a], [b]) =>
    Number(a.startsWith(".")) - Number(b.startsWith(".")) || length(a) - length(b) || compare(a, b));
  for (const [path, data] of order) {
    const folder = folderOf(path);
    for (const name of [posix.basename(folder), parseMarkdown(data.toString("utf8")).meta["name"]]) {
      if (typeof name === "string" && !byName.has(safeName(name))) byName.set(safeName(name), folder);
    }
  }
  const found = new Map<string, string>();
  for (const name of installs) {
    const folder = byName.get(safeName(name));
    if (folder !== undefined) found.set(name, folder);
  }
  builder.skip("not found in its repository", ...installs.filter((n) => !found.has(n)).map((n) => `${source.repo}/${n}`));
  source.read([...found.values()].flatMap((folder) => source.folder(folder)));
  for (const name of sorted(found.keys())) builder.skill(source, found.get(name)!, name);
}

/** The license file at its pinned commit, with the NOTICE next to it. */
export async function upstream(work: string, { repo, commit, path }: LicenseFile): Promise<Terms> {
  const cache = join(work, "licenses", `${commit}-${path.replaceAll("/", "_")}`);
  if (!existsSync(cache)) {
    mkdirSync(join(work, "licenses"), { recursive: true });
    const parts: string[] = [];
    for (const file of [path, posix.join(posix.dirname(path), "NOTICE")]) {
      parts.push((await raw(repo, commit, file))?.toString("utf8") ?? "");
    }
    writeFileSync(cache, JSON.stringify(parts));
  }
  const [text, notice] = JSON.parse(readFileSync(cache, "utf8")) as [string, string];
  return [`https://github.com/${repo}/blob/${commit}/${path}`, text, notice];
}

async function fromAas(builder: Builder, source: Source, work: string): Promise<void> {
  const locked = Object.entries(builder.lock.license_files);
  const fetched = await parallel(([, file]) => upstream(work, file), locked);
  const texts = new Map(locked.map(([key], i) => [key, fetched[i]!]));
  const chosen: [AasEntry, Given][] = [];
  for (const entry of aasCandidates(source).sort((a, b) => compare(a.id, b.id))) {
    const given = aasTerms(entry, texts);
    if (!given) {
      builder.skip("license", `${AAS}/${entry.id}`);
      continue;
    }
    const target = entry.plugin.targets["claude"];
    const support = typeof target === "string" ? target : JSON.stringify(target) ?? "";
    if (entry.category === "blockchain" || !support.includes("supported")) {
      builder.skip("topic left out or unsupported upstream", `${AAS}/${entry.id}`);
    } else chosen.push([entry, given]);
  }
  source.read(chosen.flatMap(([entry]) => source.folder(entry.path)));
  for (const [entry, given] of chosen) {
    const { meta } = parseMarkdown(source.file(`${entry.path}/SKILL.md`).toString("utf8"));
    if (!sameOrigin(meta, given.terms)) {
      builder.skip("license", `${AAS}/${entry.id}`);
      continue;
    }
    builder.skill(source, entry.path, entry.id, given, entry.license_attribution || "");
  }
}
