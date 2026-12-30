import { copyrightLines, read, trimmed } from "./grants.ts";
import { compare, rstrip, splitLines, strip } from "./text.ts";

export { copyrightLines };

export const ALLOWED: ReadonlySet<string> = new Set([
  "MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "CC-BY-4.0",
]);
// Python's re.I also matches the Turkish i forms; missing them would skip a restrictive license file.
export const LICENSE_FILE = /^(l[iİı]cen[cs]e|copy[iİı]ng)([-.][^\n]*)?(?=\n?$)/iu;
export const NOTICE_FILE = /^not[iİı]ce([-.](md|txt))?(?=\n?$)/iu;

const SPDX = new Map([
  ["mit", "MIT"], ["mit0", "MIT-0"], ["apache2.0", "Apache-2.0"], ["apache2", "Apache-2.0"],
  ["apachev2.0", "Apache-2.0"], ["bsd2clause", "BSD-2-Clause"], ["bsd3clause", "BSD-3-Clause"],
  ["3clausebsd", "BSD-3-Clause"], ["isc", "ISC"], ["cc01.0", "CC0-1.0"], ["ccby4.0", "CC-BY-4.0"],
]);

/** Map a declared license name to an SPDX id, or "" when it is not clearly one we may redistribute. */
export function spdx(name: unknown): string {
  const key = String(name).toLowerCase().replaceAll("license", "").replaceAll("version", "").replace(/[^a-z0-9.]/g, "");
  return SPDX.get(key) ?? "";
}

/** Name the license a text grants; "" when it is unknown, mixes several or adds words nobody has reviewed. */
export const classify = (text: string): string => read(text).license;

export function licenseBody(text: string, license: string): string {
  const last = "END OF TERMS AND CONDITIONS";
  if (license === "Apache-2.0" && text.includes(last)) {
    const start = text.indexOf("Apache License");
    if (start < 0) throw new Error("Apache license text without its title");
    text = text.slice(start, text.indexOf(last)) + last;
  }
  const drop = new Set(copyrightLines(text));
  const kept = splitLines(text.replaceAll("\r", "")).map(rstrip).filter((x) => !drop.has(trimmed(x)));
  return strip(kept.join("\n").replace(/\n{3,}/g, "\n\n"));
}

export function compareAll(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) {
    const order = compare(a[i]!, b[i]!);
    if (order) return order;
  }
  return a.length - b.length;
}
