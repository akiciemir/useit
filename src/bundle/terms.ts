// Which license an upstream folder grants, by the same strict rule for the bundle and the library.
import { posix } from "node:path";
import type { Source } from "./git.ts";
import { CARVE_OUT, OPEN_TERMS } from "./grants.ts";
import { ALLOWED, classify, LICENSE_FILE, NOTICE_FILE, spdx } from "./licenses.ts";
import { AAS, githubFile, type AasEntry } from "./lock.ts";
import { Skip, splitThirdParty } from "./selection.ts";
import { sorted } from "./text.ts";

/** where the license text came from, the text, the NOTICE text */
export type Terms = [where: string, text: string, notice: string];
/** What the collection calls texts that were written for it. */
const OWN_WORK = new Set(["self", "original", "personal", "community"]);
const SEE_FILE = /^(?:complete terms in|see) (?:the )?licen[cs]e(?:\.txt|\.md)?(?: file)?(?: for (?:complete |full )?terms)?\.?$/i;
export interface Given { license: string; terms: Terms }

/** The license of a repository, or of one folder in it that has its own license file. */
export function repoTerms(source: Source, folder = ""): Given {
  const prefix = folder && `${folder}/`;
  const top = [...source.tree.keys()].filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"));
  const pick = (pattern: RegExp) => sorted(top.filter((p) => pattern.test(p.slice(prefix.length))))[0];
  const found = pick(LICENSE_FILE);
  const notice = pick(NOTICE_FILE);
  const text = found === undefined ? "" : source.file(found).toString("utf8");
  return {
    license: classify(text),
    // Reviewed notes on components outside the skills are not repeated in the notices.
    terms: [found ?? "", splitThirdParty(text), notice === undefined ? "" : source.file(notice).toString("utf8")],
  };
}

/** True when the metadata takes something out of the license or leaves part of the content open. */
export function limited(meta: Record<string, unknown>): boolean {
  return CARVE_OUT.test(String(meta["license"] ?? "")) || ["license_attribution", "license_notice", "license_note"].some((key) => {
    const text = String(meta[key] ?? "");
    // Paths and names such as code-review say nothing about terms.
    return CARVE_OUT.test(text) || /\bA?GPL/.test(text) || OPEN_TERMS.test(text.replace(/\S*[/-]\S*/g, " "));
  });
}

/** License order: file in the folder, then front matter, then the given license. */
export function folderTerms(folder: string, files: Map<string, Buffer>, meta: Record<string, unknown>, given: Given): Given {
  if (limited(meta)) throw new Skip("license");
  const declared = meta["license"];
  let { license, terms } = given;
  const own = [...files.keys()].filter((f) => LICENSE_FILE.test(f));
  const first = own[0];
  if (first !== undefined) {
    const text = files.get(first)!.toString("utf8");
    license = classify(text);
    terms = [posix.join(folder, first), text, ""];
    if (own.some((f) => !ALLOWED.has(classify(files.get(f)!.toString("utf8"))))) throw new Skip("license");
  }
  // An empty list declares nothing, as in Python.
  const stated = Array.isArray(declared) ? declared.length > 0 : Boolean(declared);
  if (stated && !(own.length && SEE_FILE.test(String(declared))) && spdx(declared) !== license) {
    throw new Skip("license");
  }
  return { license, terms };
}

/** The license the collection records for an entry, when the text behind it confirms the claim. */
export function aasTerms(entry: AasEntry, texts: ReadonlyMap<string, Terms>): Given | undefined {
  const place = githubFile(entry.license_source);
  const terms = place ? texts.get(place.join("/")) : undefined;
  const license = spdx(entry.license);
  if (!terms || !ALLOWED.has(license) || classify(terms[1]) !== license) return undefined;
  // The collection can only license what was written for it, not what it copied from somewhere else.
  if (place![0] === AAS && !OWN_WORK.has(String(entry.source ?? "self"))) return undefined;
  if (limited({ license: entry.license, license_attribution: entry.license_attribution })) return undefined;
  return { license, terms };
}

/** False when the skill names another source repository than the one its license comes from. */
export function sameOrigin(meta: Record<string, unknown>, terms: Terms): boolean {
  const origin = String(meta["source_repo"] || "").toLowerCase();
  return !origin || terms[0].toLowerCase().includes(`/${origin}/`);
}
