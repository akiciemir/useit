// Confirms that a text is a standard license and nothing more.
import { hash } from "node:crypto";
import { REVIEWED } from "./reviewed.ts";
import { joinSpaces, splitLines, stripChars } from "./text.ts";

/** Lower-case words of every script, so that added text in another language is not lost. */
export const words = (text: string): string =>
  text.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export const trimmed = (line: string): string => stripChars(joinSpaces(line), "#*> ");

/** Words that make a statement about the scope of a license, in a place where only names belong. */
export const LIMITS = /\b(exclu\w*|except\w*|proprietary|confidential|not|non|only|solely|separate\w*|restrict\w*|prohibit\w*|unless|however|without|reserve[sd]?|terms|permi\w*|polyform|commercial\w*|noncommercial|other license|differ\w*|licen[cs]\w*|cover\w*|appl(y|ies)|property)\b/i;

export function copyrightLines(text: string): string[] {
  const lines = splitLines(text).map(trimmed);
  return [...new Set(lines.filter((x) =>
    (/^(copyr[iİı]ght(?![\p{L}\p{N}_])[^\n]*(\(c\)|©|\p{Nd}{4})|©|\(c\) ?\p{Nd}{4})/iu.test(x)
      // A holder without a year. A wrapped line of the license itself can start with the same word.
      || (/^copyright (by )?[\p{Lu}\p{Nd}]/iu.test(x) && x.length <= 80
        && !/^copyright (notice|holder|owner|licen|law|statement|interest|and|or|in|is|to|on|right|protect|disclaim|treat|act|grant)/i.test(x)))
    && !x.includes("[yyyy]") && !x.includes("{yyyy}")))];
}

const MIT_START = "permission is hereby granted free of charge";
const BSD_START = "redistribution and use in source and binary forms";
const APACHE_START = "terms and conditions for use reproduction and distribution 1 definitions";

/** Statements next to a license name that take something out of it. */
export const CARVE_OUT = /\bexclu(?:d|sive|sion)|\bexcept|\bproprietary|\bconfidential|\bnon-?commercial|\ball rights reserved|\bnot (?:be )?(?:covered|licen[cs]ed|included|permitted|allowed|part of|for)|\bdo(?:es)? not (?:cover|apply|grant|include|extend)|\brestrict|\bseparate(?:ly)? licen|\bintellectual property|\bremains? (?:the )?(?:property|copyright)|\bsource.available|\bpolyform/i;

/** Notes on the origin of a skill that leave some of its content without a confirmed license. */
export const OPEN_TERMS = /\bseparate|\boutside this\b|\bonly\b|\bown terms\b|\bobtain\b|\bconfirm\b|\bverify\b|\breview\b|\bcheck\b|\bmay have\b|\bpredates\b/i;

// license, first words, last words, hashes of the words between them. Texts that differ from the standard have a comment.
const GRANTS: [license: string, start: string, end: string, hashes: string[]][] = [
  ["MIT-0", MIT_START, "other dealings in the software", ["a181c333030f65eb"]],
  ["MIT", MIT_START, "other dealings in the software", ["0cf21bdfd1964a97"]],
  // "skill" in place of "software"
  ["MIT", MIT_START, "other dealings in the skill", ["375173958ccf3995"]],
  // without the sentence on persons who receive the software and without the one on liability
  ["MIT-0", MIT_START, "particular purpose and noninfringement", ["a8e649629a0a7507"]],
  // ends before the disclaimer; a disclaimer with other words stays in the rest
  ["MIT", MIT_START, "copies or substantial portions of the software", ["7616ebe355b83858"]],
  ["ISC", "permission to use copy modify and or distribute this software", "performance of this software", ["217da0747cec63a2"]],
  ["BSD-2-Clause", BSD_START, "possibility of such damage", ["986c3c3199a93b91"]],
  ["BSD-3-Clause", BSD_START, "possibility of such damage", ["80893eeaf2524b3e"]],
  ["Apache-2.0", APACHE_START, "accepting any such warranty or additional liability", [
    "c876a853e3837603",
    // retyped by their authors: small words differ, or the reference to the appendix is missing; no term changes
    "713e04702e818ae8", "d0ea7aff9ffc335e", "d04f4f3a9f81c189", "fe3976f6745054ff", "4c947c70579e1b6e", "23c01f1618911662", "e0c97b9f062900f3", "d88f737a1659036f",
  ]],
  // "support" in place of "additional liability" in section 9
  ["Apache-2.0", APACHE_START, "accepting any such warranty or support", ["6003edef58832c2e"]],
  ["Apache-2.0", "appendix how to apply the apache license to your work", "identification within third party archives", ["5632e3d7e64b7ad9"]],
  ["Apache-2.0", "licensed under the apache license version 2 0 the license", "limitations under the license", ["7a46cf4a5d56898d"]],
  ["CC0-1.0", "creative commons corporation is not a law firm", "with respect to this cc0 or use of the work", ["e3ba2aff64372f53"]],
  // the same text without the introduction, as creativecommons.org shows it
  ["CC0-1.0", "statement of purpose", "with respect to this cc0 or use of the work", ["4f8ab63ace774f37"]],
  ["CC-BY-4.0", "creative commons corporation creative commons is not a law firm", "creative commons may be contacted at creativecommons org", ["a6e6248ab304e0e2"]],
  ["CC-BY-4.0", "this work is licensed under", "mountain view ca 94042 usa", ["abd22678172087d3"]],
];

const HOLDER = /\bneither the name of (?:the )?(?:[^ ]+ ){0,8}?nor the names of (?:its|the|any) contributors\b/;

const TITLES = [
  "apache license version 2 0 all rights reserved apache license version 2 0 january 2004",
  "apache license version 2 0 january 2004", "https www apache org licenses", "https creativecommons org publicdomain zero 1 0", "http www apache org licenses", "http creativecommons org publicdomain zero 1 0",
  "end of terms and conditions", "apache license version 2 0", "apache license 2 0", "apache license",
  "the mit license mit", "the mit license", "mit license mit", "mit license", "mit no attribution license", "mit no attribution", "mit 0",
  "bsd 3 clause new or revised license", "bsd 3 clause license", "bsd 2 clause simplified license", "bsd 2 clause license", "isc license",
  "cc0 1 0 universal", "creative commons legal code", "attribution 4 0 international cc by 4 0", "attribution 4 0 international", "all rights reserved",
];

export interface Reading {
  /** SPDX id, "" when the text is not confirmed. */
  license: string;
  /** The words that no standard text explains. */
  rest: string;
}

/** A copyright line that names years and holders and says nothing else, in any language. */
function namesOnly(line: string): boolean {
  const names = line.replace(/all rights reserved/i, "");
  return !LIMITS.test(names) && names.length <= 200 && !/[。；！？]|(?<!\b(?:inc|ltd|pte|pty|sp|co|corp|llc|gmbh|jr|sr|al|s\.a|\p{L}))[.;!?]\s+[\p{L}\p{N}]/iu.test(names);
}

/** Take away every standard part. Whatever is left could change the terms, so it needs a review. */
export function read(text: string): Reading {
  const named = new Set(copyrightLines(text).filter(namesOnly));
  let rest = words(splitLines(text).filter((x) => !named.has(trimmed(x))).join("\n"))
    .replace(/\b(?:[1-4]|[a-d]) (?=redistributions |neither the name )/g, "");
  rest = rest.replace(HOLDER, (found) => (LIMITS.test(found) ? found : "neither the name of holder nor the names of its contributors"));
  rest = ` ${rest} `;
  const found = new Set<string>();
  for (const [license, start, end, hashes] of GRANTS) {
    for (let from = rest.indexOf(` ${start} `); from >= 0; from = rest.indexOf(` ${start} `, from + 1)) {
      const last = rest.indexOf(` ${end} `, from);
      if (last < 0) break;
      const stop = last + end.length + 1;
      if (!hashes.includes(hash("sha256", rest.slice(from + 1, stop), "hex").slice(0, 16))) continue;
      rest = rest.slice(0, from) + rest.slice(stop);
      found.add(license);
      from--;
    }
  }
  for (const title of TITLES) rest = rest.replaceAll(` ${title} `, " ");
  rest = rest.trim();
  const review = rest && REVIEWED.get(hash("sha256", rest, "hex").slice(0, 16));
  if (review && review.license) found.add(review.license);
  const license = found.size === 1 && (!rest || review) ? [...found][0]! : "";
  return { license, rest };
}
