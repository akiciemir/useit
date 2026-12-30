export interface Review {
  /** Set when the words themselves are the grant, because no standard text stands next to them. */
  license: string;
  why: string;
}

/**
 * What stands next to a standard license, or takes its place, read in full and found to restrict nothing we copy.
 * The key is the hash of the left-over words, so any change to them needs a new review.
 */
export const REVIEWED: ReadonlyMap<string, Review> = new Map([
  ["bce779f6ae71d0bb", { license: "CC-BY-4.0", why: "LICENSE-CONTENT of agentic-awesome-skills: its own texts are CC BY 4.0, its code MIT; the origin of each skill is checked separately" }],
  ["66c373645a44c854", { license: "", why: "Apache appendix with the name of the owner left blank" }],
  ["bbc61039a332c568", { license: "CC-BY-4.0", why: "the official summary of CC BY 4.0 with a recommended attribution" }],
  ["3ee83ade688939bb", { license: "", why: "Apache appendix, retyped" }],
  ["4cc4a94fd14a84fc", { license: "", why: "names SKILL.md, the only file of the skill, as covered; excludes a hosted platform that is not in it" }],
  ["757faa54a07c9954", { license: "", why: "says where the skill comes from and that its source declares MIT" }],
  ["4dc9e319dbe4d9b1", { license: "CC-BY-4.0", why: "CC BY 4.0 for the pack; says that cited standards are not reproduced" }],
  ["e61a2e727e20f5aa", { license: "CC-BY-4.0", why: "a one-sentence summary of CC BY 4.0 with its address" }],
  ["d8ca4e116bf548da", { license: "", why: "licenses of libraries in bridge/tool-worker.cjs, a file outside all skills" }],
  ["d5a17760c248c52d", { license: "", why: "Apache appendix, then a few words without meaning that state no term" }],
  ["7d915f6015017083", { license: "", why: "names three.js, which is MIT too, with its address" }],
  ["cc1d3b0234846714", { license: "", why: "the word license" }],
  ["ba5149b77c77f2f8", { license: "CC-BY-4.0", why: "a short grant of CC BY 4.0 for SKILL.md, the only file of the skill" }],
  ["9d42c34f2500bae9", { license: "", why: "name and address of the author" }],
  ["7938dfa2f9adce4d", { license: "", why: "title of the Apache appendix" }],
  ["c93fc568c5a66c9a", { license: "", why: "Apache appendix, retyped" }],
  ["385c709510f516a7", { license: "CC-BY-4.0", why: "names CC BY 4.0 by SPDX id and points to its official text" }],
  ["3fafa3c58c62ad41", { license: "", why: "leads to the address of the license" }],
]);
