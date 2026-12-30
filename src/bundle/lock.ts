// sources.lock.json and the refresh that pins newer upstream commits.
import { unescape } from "../packages/html-entities/index.ts";
import { fetchUrl, head, parallel, Source } from "./git.ts";
import { compareAll } from "./licenses.ts";
import { sorted } from "./text.ts";

export const AAS = "sickn33/agentic-awesome-skills";
export const WSH = "wshobson/agents";
export const OMC = "Yeachan-Heo/oh-my-claudecode";

export interface LicenseFile { repo: string; commit: string; path: string }
export interface Lock {
  checked: string;
  sources: Record<string, string>;
  skills_sh: Record<string, { commit: string; installs: Record<string, number> | Map<string, number> }>;
  license_files: Record<string, LicenseFile>;
  exclude: Record<string, string>;
}
export interface AasEntry {
  id: string; path: string; category?: string; risk?: string; license?: unknown;
  license_source?: unknown; license_attribution?: string; source?: unknown;
  plugin: { targets: Record<string, unknown> };
}

export function githubFile(url: unknown): [repo: string, ref: string, path: string] | undefined {
  const match = /^https:\/\/(?:github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)|raw\.githubusercontent\.com\/([^/]+\/[^/]+))\/([^/]+)\/([^?#]+)/
    .exec(typeof url === "string" ? url : "");
  return match ? [(match[1] ?? match[2])!, match[3]!, match[4]!] : undefined;
}

export function aasCandidates(source: Source): AasEntry[] {
  const index = JSON.parse(source.file("skills_index.json").toString("utf8")) as AasEntry[];
  return index.filter((x) => x.risk === "safe" || x.risk === "none");
}

// JSON.stringify moves digit-only keys first; a Map keeps the order it was given.
export function dumps(value: unknown, indent = ""): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const inner = `${indent} `;
  if (Array.isArray(value)) {
    return value.length ? `[\n${value.map((x) => inner + dumps(x, inner)).join(",\n")}\n${indent}]` : "[]";
  }
  const entries = value instanceof Map ? [...value] : Object.entries(value);
  if (!entries.length) return "{}";
  return `{\n${entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${dumps(v, inner)}`).join(",\n")}\n${indent}}`;
}

export async function refresh(old: Partial<Lock>, work: string): Promise<Lock> {
  const page = unescape((await fetchUrl("https://www.skills.sh/"))?.toString("utf8") ?? "").replaceAll('\\"', '"');
  const repos = new Map<string, Map<string, number>>();
  for (const [, repo, name, installs] of page.matchAll(/\{"source":"([^"]+)","skillId":"([^"]+)"[^{}]*?"installs":(\p{Nd}+)/gu)) {
    if (!repos.has(repo!)) repos.set(repo!, new Map());
    repos.get(repo!)!.set(name!, Number(installs));
  }
  if (repos.size < 20) throw new Error("skills.sh front page no longer holds the leaderboard");
  const names = sorted(repos.keys()).filter((r) => /^[\p{L}\p{N}_.-]+\/[\p{L}\p{N}_.-]+$/u.test(r));
  const pinned: Record<string, string> = {};
  for (const repo of [AAS, WSH, OMC]) pinned[repo] = await head(repo);
  const commits = await parallel((name) => head(name), names);
  const wanted = new Map<string, [string, string, string]>();
  for (const entry of aasCandidates(await Source.open(work, AAS, pinned[AAS]!))) {
    const place = githubFile(entry.license_source);
    if (place) wanted.set(place.join("/"), place);
  }
  const refs = [...wanted.values()].sort(compareAll);
  const heads = await parallel(([repo, ref]) => head(repo, ref), refs);
  const licenses: Record<string, LicenseFile> = {};
  refs.forEach(([repo, ref, path], i) => {
    const commit = heads[i];
    if (commit) licenses[`${repo}/${ref}/${path}`] = { repo, commit, path };
  });
  const skills: Lock["skills_sh"] = {};
  names.forEach((repo, i) => {
    const commit = commits[i];
    const found = repos.get(repo)!;
    if (commit) skills[repo] = { commit, installs: new Map(sorted(found.keys()).map((n) => [n, found.get(n)!])) };
  });
  const today = new Date();
  const two = (n: number): string => String(n).padStart(2, "0");
  return {
    checked: `${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}`,
    sources: pinned, skills_sh: skills, license_files: licenses, exclude: old.exclude ?? {},
  };
}
