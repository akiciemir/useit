import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { readItem } from "../parse.ts";
import { downloadsDir } from "../paths.ts";
import type { Item } from "../types.ts";
import { readManifest } from "./catalog.ts";
import { choose, folderFiles } from "./choose.ts";
import { notOurs, remove, replaceable, swap, writeManifest } from "./folder.ts";
import { openRepo, readBlobs } from "./git.ts";
import { DeadRepo, DownloadError, MAX_FOLDER, MAX_PATH, type RepoPlan } from "./settings.ts";
import type { Shared } from "./shared.ts";
import { baseName, compareText, decode, isLicenseFile, licenseId, safePath } from "./text.ts";

export interface Fetched {
  items: Item[];
  skipped: Record<string, number>;
}

/** Download one repo, build its folder aside and put it in place. */
export async function fetchRepo(job: RepoPlan, shared: Shared, scratch: string): Promise<Fetched> {
  const { repo } = job;
  const { signal } = shared;
  const target = join(downloadsDir(), repo.replace("/", "__"));
  const clone = mkdtempSync(join(scratch, "folder-"));
  const build = mkdtempSync(join(scratch, "folder-"));
  const claimed = new Set<string>();
  const kept: Item[] = [];
  try {
    if (!replaceable(target, repo)) throw notOurs(target);
    const { commit, files } = await openRepo(repo, clone, signal).catch((error: unknown) => {
      if (error instanceof DeadRepo && !readManifest(target) && replaceable(target, repo)) {
        writeManifest(target, { repo, commit: "", complete: true, error: error.message, hashes: [], bundled: [], items: [] });
      }
      throw error;
    });
    const docs = new Map([...files].filter(([path]) => baseName(path) === "SKILL.md"));
    // LICENSE-CONTENT and the like describe the texts, a plain LICENSE often only the code.
    const isCode = (path: string) => Number(!path.toLowerCase().includes("content"));
    const licenses = [...files.keys()].filter((path) => !path.includes("/") && isLicenseFile(path))
      .sort((a, b) => isCode(a) - isCode(b) || compareText(a, b));
    const blobs = await readBlobs(clone, [...docs.values(), ...licenses.map((path) => files.get(path)!)], signal);
    const { chosen, skipped, complete, bundled } = choose(job, docs, blobs, shared, claimed);
    const wanted = folderFiles(chosen, docs, files);
    const missing = [...wanted.values()].flat().map((path) => files.get(path)!).filter((oid) => !blobs.has(oid));
    for (const [oid, data] of await readBlobs(clone, missing, signal)) blobs.set(oid, data);

    const texts = licenses.map((path) => decode(blobs.get(files.get(path)!))).filter(Boolean);
    let rootLicense = "";
    for (const text of texts) if ((rootLicense = licenseId(text))) break;
    if (texts.length > 0) writeFileSync(join(build, "_LICENSE.txt"), texts.join("\n\n"));

    const installed = [...chosen].map(([name, source]) => ({
      name,
      item: install({
        repo, name, source, members: wanted.get(name)!, files, blobs, rootLicense,
        folder: join(build, name), target: join(target, name),
      }),
    }));
    const risks = await Promise.all(
      installed.map(({ name, item }) => (item ? shared.scanner.scan(join(build, name)) : "unusable")),
    );
    installed.forEach(({ name, item }, i) => {
      const risk = risks[i]!;
      if (item && (risk === "safe" || risk === "warn")) {
        kept.push({ ...item, risk });
        return;
      }
      skipped[risk] = (skipped[risk] ?? 0) + 1;
      remove(join(build, name));
    });
    if (signal.aborted) throw new DownloadError("stopped");
    writeManifest(build, { repo, commit, complete, error: "", hashes: [...claimed], bundled, items: kept });
    swap(build, target, repo);
    shared.settle(claimed.size, kept.length);
    return { items: kept, skipped };
  } catch (error) {
    shared.settle(claimed.size, 0, claimed);
    const old = readManifest(target);
    if (old) shared.keep(old);
    throw error;
  } finally {
    remove(clone);
    remove(build);
  }
}

export interface Source {
  repo: string;
  name: string;
  /** Path of the SKILL.md in the repo. */
  source: string;
  members: string[];
  files: Map<string, string>;
  blobs: Map<string, Buffer>;
  /** Where the files are written, and where they will be after the swap. */
  folder: string;
  target: string;
  rootLicense: string;
}

/** Write one skill folder. Returns its item, or undefined when it is not usable. */
export function install(skill: Source): Item | undefined {
  const { repo, name, folder, target } = skill;
  const prefix = skill.source.length - "SKILL.md".length;
  const written = new Set<string>();
  let total = 0;
  let ownLicense: string | undefined;
  for (const path of skill.members) {
    const relative = path.slice(prefix);
    const data = skill.blobs.get(skill.files.get(path)!);
    if (!data?.length || data.includes(0) || total + data.length > MAX_FOLDER) continue;
    if (written.has(relative.toLowerCase()) || !safePath(relative)) continue;
    if (Math.max(join(folder, relative).length, join(target, relative).length) > MAX_PATH) continue;
    try {
      mkdirSync(dirname(join(folder, relative)), { recursive: true });
      writeFileSync(join(folder, relative), data, { flag: "wx" });
    } catch (error) {
      // Name clashes, or a virus scanner that locks one file, must not lose the whole repo.
      if ((error as NodeJS.ErrnoException).code === "ENOSPC") throw error;
      continue;
    }
    total += data.length;
    written.add(relative.toLowerCase());
    if (ownLicense === undefined && isLicenseFile(relative)) ownLicense = licenseId(decode(data));
  }
  if (!written.has("skill.md")) return undefined;
  const item = readItem(join(folder, "SKILL.md"), "skill", "downloaded", { id: `${repo}/${name}`, repo });
  if (!item) return undefined;
  // A skill with its own unrecognised license must not inherit the one of the repo.
  return { ...item, path: resolve(target, "SKILL.md"), license: item.license || (ownLicense ?? skill.rootLicense) };
}
