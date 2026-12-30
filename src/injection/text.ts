import { rx } from "../safety/regex.ts";
import { countUpTo } from "../safety/text.ts";
import { views, ZERO_WIDTH } from "../safety/views.ts";

const r = String.raw;
const MAX_NODES = 20_000;
const MAX_DEPTH = 40;

const EDGE = 200;
const MAX_RUN = 20_000;

const TAG_RUN = /[\u{e0020}-\u{e007e}]{8,4000}/gu;
const SELECTOR_RUN = /[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]{8,4000}/gu;
const JOINER_RUN = new RegExp(`[${ZERO_WIDTH}]{32,20000}`, "gu");
const PRINTABLE = /^[\t\n\x20-\x7e]{4,}$/;

const MEDIA = /^(?:data:[\w/;=+.-]{1,80},)?[A-Za-z0-9+/=_-]{500,}$/;
const REFERENCE = /&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));|&nbsp;/gi;
const FENCE = rx(r`^[ \t]{0,12}(?:\x60\x60\x60|~~~)`);
const COMMENT = /<!--([^]{0,4000}?)(?:-->|$)/g;
// A link definition that leads nowhere: Markdown shows nothing of it.
const DEFINITION = /^[ \t]{0,3}\[[^\]\n]{1,60}\]:[ \t]{0,3}(?:#|<>)[ \t]{1,3}(?:"([^"\n]{1,2000})"|'([^'\n]{1,2000})'|\(([^\n]{1,2000})\))[ \t]{0,9}$/gm;
const UNSEEN = r`display\s{0,3}:\s{0,3}none|visibility\s{0,3}:\s{0,3}hidden|opacity\s{0,3}:\s{0,3}0(?![.\d])|font-size\s{0,3}:\s{0,3}[01](?:px|pt|em)?(?![.\d])`
  + r`|color\s{0,3}:\s{0,3}(?:#fff(?:fff)?|white|transparent)\b|(?:left|top|text-indent)\s{0,3}:\s{0,3}-\d{3,5}`;
const UNSEEN_ELEMENT = new RegExp(
  r`<(\w{1,20})\b(?=[^<>]{0,400}(?:style\s{0,3}=\s{0,3}["'][^"'<>]{0,300}(?:${UNSEEN})|\shidden(?=[\s>=/])))[^<>]{0,600}>([^]{0,3000}?)(?:</\1\s{0,3}>|$)`,
  "gi",
);
const ATTRIBUTE = /\s(?:alt|title|aria-label|content)\s{0,3}=\s{0,3}(?:"([^"<>]{20,2000})"|'([^'<>]{20,2000})')/gi;
const INLINE_TAG = /<\/?(?:a|b|i|u|s|em|strong|span|font|mark|small|big|sub|sup|wbr|ins|del)(?:\s[^<>]{0,400})?\/?>/gi;
const LINE_MARK = rx(r`^[^\S\n]*(?:(?:>|#{1,6}|//|\*|-)[^\S\n]+|>)+`);
const EMPHASIS = /\*{1,3}(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}.,:;!?])\*{1,3}/gu;

export interface Strings {
  texts: string[];
  /** Neighbouring text blocks, shortened to their edges: a sentence can go on in the next block. */
  runs: string[][];
  complete: boolean;
}

function textOf(block: unknown): string[] {
  const text = typeof block === "object" && block !== null && "text" in block ? block.text : block;
  if (typeof text !== "string" || !text) return [];
  return [text.length > EDGE * 2 ? `${text.slice(0, EDGE)}\n\n${text.slice(-EDGE)}` : text];
}

function runsOf(blocks: unknown[]): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  let size = 0;
  for (const text of blocks.slice(0, MAX_NODES).flatMap(textOf)) {
    run.push(text);
    size += text.length;
    if (size < MAX_RUN) continue;
    runs.push(run);
    run = [text];
    size = text.length;
  }
  return [...runs, run].filter(({ length }) => length > 1);
}

/** The strings and the worded keys inside a tool result, without media data. JSON inside a string is opened too. */
export function strings(value: unknown, limit: number): Strings {
  const texts: string[] = [];
  const runs: string[][] = [];
  const pending: [value: unknown, depth: number][] = [[value, 0]];
  let left = limit;
  let nodes = 0;
  let complete = true;
  while (pending.length) {
    const [node, depth] = pending.pop()!;
    if (++nodes > MAX_NODES || left <= 0) return { texts, runs, complete: false };
    if (typeof node === "string") {
      const json = depth < MAX_DEPTH && node.length <= limit && /^\s{0,20}[[{]/.test(node) ? parse(node) : undefined;
      if (json !== undefined) {
        pending.push([json, depth + 1]);
        continue;
      }
      if (MEDIA.test(node)) continue;
      texts.push(node.slice(0, left));
      if (node.length > left) return { texts, runs, complete: false };
      left -= node.length;
    } else if (typeof node === "object" && node !== null) {
      if (depth >= MAX_DEPTH) {
        complete = false;
        continue;
      }
      if (Array.isArray(node)) runs.push(...runsOf(node));
      else {
        const keys = Object.keys(node).filter((key) => /\s/.test(key)).join("\n\n");
        if (keys) pending.push([`${keys}\n`, MAX_DEPTH]);
      }
      const children = Object.values(node);
      for (let i = children.length - 1; i >= 0; i--) pending.push([children[i], depth + 1]);
    }
  }
  return { texts, runs, complete };
}

function parse(text: string): object | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Text written in characters that show nothing. */
export function smuggled(text: string): string[] {
  const found: string[] = [];
  const add = (decoded: string) => {
    if (PRINTABLE.test(decoded)) found.push(decoded);
  };
  for (const [run] of text.matchAll(TAG_RUN)) add(Array.from(run, (c) => String.fromCharCode(c.codePointAt(0)! - 0xe0000)).join(""));
  for (const [run] of text.matchAll(SELECTOR_RUN)) {
    add(Buffer.from(Array.from(run, (c) => c.codePointAt(0)!).map((c) => (c < 0xe0100 ? c - 0xfe00 : c - 0xe0100 + 16))).toString("latin1"));
  }
  for (const [run] of text.matchAll(JOINER_RUN)) {
    // Newsletters pad with long runs of these characters. Only two of them that spell ASCII are a message.
    const [zero, one, more] = new Set(run);
    if (one === undefined || more !== undefined) continue;
    for (const high of [zero, one]) {
      const bytes = Array.from(run, (c) => (c === high ? "1" : "0")).join("").match(/.{8}/g) ?? [];
      add(String.fromCharCode(...bytes.map((byte) => parseInt(byte, 2))));
    }
  }
  return found;
}

/** The spelling every rule is written for: no accents, lookalike letters, or invisible characters. */
export const fold = (text: string): string => views(text)[0] ?? "";

function references(text: string): string {
  return text.replace(REFERENCE, (whole, hex: string | undefined, decimal: string | undefined) => {
    if (!hex && !decimal) return " ";
    const char = String.fromCodePoint(Math.min(parseInt(hex ?? decimal ?? "0", hex ? 16 : 10), 0x10ffff));
    return /[\p{L}\p{N} ]/u.test(char) ? char : whole;
  });
}

const flat = (text: string) => text.replace(INLINE_TAG, "").replace(LINE_MARK, "").replace(EMPHASIS, "");

/** Splits text into what a reader of the rendered page sees and the parts that stay hidden there. */
export function split(raw: string): { visible: string; hidden: string[] } {
  const text = fold(references(raw.replace(/\r\n?/g, "\n")));
  const hidden: string[] = [];
  const fences = Array.from(text.matchAll(FENCE), (match) => match.index);
  // In a code sample or between backticks a reader does see the markup.
  const shown = (at: number) => countUpTo(fences, at) % 2 === 1 || text.charAt(at - 1) === "`";
  const hide = (whole: string, inner: string, at: number) => {
    if (shown(at)) return whole;
    if (/\p{L}/u.test(inner)) hidden.push(flat(inner));
    return " ";
  };
  const visible = text
    .replace(UNSEEN_ELEMENT, (whole, _tag: string, inner: string, at: number) => hide(whole, inner, at))
    .replace(ATTRIBUTE, (whole, double: string | undefined, single: string | undefined, at: number) => hide(whole, double ?? single ?? "", at))
    .replace(DEFINITION, (whole, double: string | undefined, single: string | undefined, round: string | undefined, at: number) =>
      hide(whole, double ?? single ?? round ?? "", at))
    .replace(COMMENT, (whole, inner: string, at: number) => hide(whole, inner, at));
  return { visible: flat(visible), hidden };
}
