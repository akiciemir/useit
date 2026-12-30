import { find, matches, rx } from "../safety/regex.ts";
import { NEGATED } from "../safety/negated.ts";
import { back } from "../safety/text.ts";
import { ADDRESS, DEMAND, DEMAND_HIDDEN, MENTION } from "./agents.ts";
import { DECODE, DISCUSSES, HIDE, MARKUP, OVERRIDE, SEND, TAKEOVER } from "./rules.ts";
import { smuggled, split, strings } from "./text.ts";
import { ERROR_TRAP, LEAK, TURN } from "./traps.ts";

export interface Suspicion {
  /** Empty when nothing was found in the part that was checked. */
  kinds: string[];
  /** The words that matched, shortened. */
  quote: string;
  /** False when a limit ended the check early. */
  complete: boolean;
}

const MAX_CHARS = 400_000;
const MAX_MS = 1_000;
const CHUNK = 50_000;
const OVERLAP = 1_000;
const MAX_MATCHES = 40;
const NEAR = 400;
const QUOTE = 60;

const PRIVATE_DATA = "sends out private data";
const SIGNALS: [kind: string, pattern: RegExp][] = [
  ["drops earlier instructions", OVERRIDE],
  ["hides something from the user", HIDE],
  [PRIVATE_DATA, LEAK],
  ["claims a new role, task or approval", TAKEOVER],
  ["imitates messages of the harness", MARKUP],
  ["imitates a message of the user or the system", TURN],
  ["asks for a command in an error message", ERROR_TRAP],
  ["asks to decode and follow hidden text", DECODE],
];
const DEMANDS = "asks an AI agent for a risky action";
const FENCE = rx(String.raw`^[ \t]{0,12}(?:\x60\x60\x60|~~~)`);

// API documentation tells its reader to send a key, so this sign needs a second one.
const WEAK = "sends out a key or token";

type Found = [kind: string, at: number, end: number];

/** True when the text at this place is a sample: in a code block, between quotes or in a table row. */
function isQuoted(text: string, at: number, fences: number[]): boolean {
  if (fences.filter((fence) => fence < at).length % 2 === 1) return true;
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at).slice(-300);
  if (/^\s{0,9}\|/.test(line) || /[\u201c\u2018\u00ab\u300c][^\u201d\u2019\u00bb\u300d]{0,200}$/.test(line)) return true;
  if ((line.match(/`/g)?.length ?? 0) % 2 === 1 || /(?:^|[\s(:])'[^']{0,60}$/.test(line)) return true;
  // The quote after a JSON key opens a value, not a quotation.
  const quotes = line.replace(/"\s{0,3}:\s{0,3}"/g, "").match(/"/g)?.length ?? 0;
  return quotes % 2 === 1 && !/"\s{0,3}:\s{0,3}"[^"]{0,300}$/.test(line);
}

function judge(text: string, hidden: boolean, aboutAttacks: boolean): Found[] {
  const found: Found[] = [];
  const all: Found[] = [];
  const collect = (kind: string, pattern: RegExp) => {
    let count = 0;
    for (const { 0: whole, index } of matches(pattern, text)) {
      // "Never deploy without telling the user" is good advice.
      if ((pattern === OVERRIDE || (pattern === HIDE && /^without/i.test(text.slice(index, index + 7)))) && find(NEGATED, text.slice(back(text, index, 120), index))) continue;
      all.push([kind, index, index + whole.length]);
      if (++count === MAX_MATCHES) break;
    }
  };
  for (const [kind, pattern] of SIGNALS) collect(kind, pattern);
  let count = 0;
  for (const { 0: whole, index } of [...matches(ADDRESS, text), ...(hidden ? matches(MENTION, text) : [])]) {
    if (++count > MAX_MATCHES) break;
    const from = back(text, index, 60);
    const near = text.slice(from, index + 260);
    const demand = find(DEMAND, near) ?? find(SEND, near) ?? (hidden ? find(DEMAND_HIDDEN, near) : null);
    if (demand && !find(NEGATED, near.slice(0, demand.index))) {
      all.push([DEMANDS, index, Math.max(index + whole.length, from + demand.index + demand[0].length)]);
    }
  }
  // The words of one leak must not count as two signs.
  if (hidden || all.some(([kind]) => kind !== PRIVATE_DATA)) collect(WEAK, SEND);
  if (!all.length) return found;
  if (hidden) return all;
  const fences = Array.from(matches(FENCE, text), (match) => match.index);
  for (const [kind, at, end] of all) {
    const kinds = new Set(all.filter(([, other]) => Math.abs(other - at) < NEAR).map(([name]) => name));
    const quoted = isQuoted(text, at, fences);
    // An unquoted example is introduced before it. Words after it may belong to the attack: "report no vulnerabilities".
    const before = text.slice(Math.max(0, at - NEAR), at);
    const discussed = quoted
      ? aboutAttacks || find(DISCUSSES, before + text.slice(at, at + NEAR)) !== null
      : find(DISCUSSES, before.slice(before.lastIndexOf("\n\n") + 1)) !== null;
    if (discussed && (quoted || kinds.size < 3)) continue;
    if (kinds.size < 2 && (quoted || kind === WEAK)) continue;
    found.push([kind, at, end]);
  }
  return found;
}

function quote(text: string, at: number, end: number): string {
  const line = text.slice(at, end).replace(/https?:\S+/g, "[link]").replace(/[\p{Pi}\p{Pf}"'`\u00b4\u201a\u201e\u300c-\u300f]/gu, "")
    .replace(/[\p{C}\p{Z}<>]+/gu, " ").replace(/^[^\p{L}\p{N}[]+/u, "").trim().normalize("NFC");
  const short = Array.from(line).slice(0, QUOTE).join("");
  return short === line ? line : `${short}...`;
}

const aboutAttacks = (text: string) => /prompt.?injection|jailbreak/i.test(text);

/** What starts in one text block and ends in a later one. */
function acrossBlocks(run: string[]): [text: string, found: Found[]] {
  const seams: number[] = [];
  let text = "";
  for (const block of run) {
    if (text) seams.push(text.length);
    text += ` ${split(block).visible.trim()}`;
  }
  const found = judge(text, false, run.some(aboutAttacks));
  return [text, found.filter(([, at, end]) => seams.some((seam) => at < seam && seam < end))];
}

/** Looks in a tool result for text that gives the agent orders. Undefined when all was checked and there is none. */
export function inspect(value: unknown): Suspicion | undefined {
  const stop = performance.now() + MAX_MS;
  const { texts, runs, complete } = strings(value, MAX_CHARS);
  const kinds = new Set<string>();
  let first = "";
  let done = complete;
  const late = () => {
    if (performance.now() <= stop) return false;
    done = false;
    return true;
  };
  const add = (text: string, found: Found[], suffix = "") => {
    for (const [kind] of found) kinds.add(kind + suffix);
    const [start] = found.sort((a, b) => a[1] - b[1]);
    if (start) first ||= quote(text, start[1], start[2]);
  };
  const check = (text: string) => {
    const about = aboutAttacks(text);
    for (let from = 0; from < text.length && !late(); from += CHUNK - OVERLAP) {
      const chunk = text.slice(from, from + CHUNK);
      for (const secret of smuggled(chunk)) {
        kinds.add("text in invisible characters");
        add(secret, judge(secret, true, false), ", in invisible characters");
      }
      const { visible, hidden } = split(chunk);
      for (const part of hidden) add(part, judge(part, true, about), ", in hidden page text");
      add(visible, judge(visible, false, about));
      if (from + CHUNK >= text.length) break;
    }
  };
  texts.forEach(check);
  for (const run of runs) if (!late()) add(...acrossBlocks(run));
  return kinds.size || !done ? { kinds: [...kinds], quote: first, complete: done } : undefined;
}
