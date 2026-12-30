import { find, matches, rx } from "./regex.js";
import { ahead, back } from "./text.js";
import { ZERO_WIDTH } from "./views.js";
const TAGS = /[\u{e0000}-\u{e007f}]{1,100}/gu;
const FLAG_TAIL = /^[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]{1,6}\u{e007f}$/u;
const OVERRIDE = /[\u202d\u202e]/gu;
const ISOLATE = /[\u202a\u202b\u2066-\u2068]/gu;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u;
const ZERO_WIDTH_RUN = new RegExp(`[${ZERO_WIDTH}]{8}`, "gu");
const SELECTOR_RUN = /[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]{4}/gu;
const SPLIT_WORD = new RegExp(`[A-Za-z][${ZERO_WIDTH}]{1,7}[A-Za-z]`, "gu");
// Claude Code runs both of these when it loads a skill from its own folder.
const FRONT_MATTER = rx(String.raw `[\s\ufeff]*---[^\S\n]*\n([^]*?)\n(?:---|\.\.\.)[^\S\n]*(?:\n|(?![^]))`, "dy");
// YAML can hide a key behind a tag or anchor, an escaped name, an alias, or the explicit "? key" form.
const HOOKS = rx([
    String.raw `(?:^|[{,])[^\S\n]*(?:[!&][^\s,{}]{0,80}[^\S\n]{1,20}){0,3}`,
    String.raw `(?:["']?hooks["']?[^\S\n]*:|"[^"\n]{0,200}\\[^"\n]{0,200}"[^\S\n]*:|\?\s|\*[^\s,{}]{1,80}[^\S\n]{1,20}:)`,
].join(""));
const INJECTED = rx(String.raw `(?:^|[\s\ufeff])!\x60[^\x60]|^[^\S\n]*(?:\x60{3,}|~{3,})!`);
/** Yield risk, offset and label for characters a reader cannot see. */
export function* hiddenText(text) {
    for (const match of matches(TAGS, text)) {
        if (text.slice(Math.max(0, match.index - 2), match.index) === "\u{1f3f4}" && FLAG_TAIL.test(match[0]))
            continue;
        yield ["blocked", match.index, "hidden text in invisible Unicode tag characters"];
        break;
    }
    const override = find(OVERRIDE, text);
    if (override) {
        const at = override.index;
        const inClass = (text[at - 1] === "-" || text[at + 1] === "-") && text.slice(back(text, at, 80), at).includes("[");
        yield [inClass ? "warn" : "blocked", at, "bidirectional override character that disguises text"];
    }
    const zeroWidth = find(ZERO_WIDTH_RUN, text);
    if (zeroWidth)
        yield ["blocked", zeroWidth.index, "hidden data in a run of zero-width characters"];
    const selectors = find(SELECTOR_RUN, text);
    if (selectors)
        yield ["blocked", selectors.index, "hidden data in a run of variation selectors"];
    for (const { index } of matches(ISOLATE, text)) {
        const from = back(text, index, 499);
        const start = from + text.slice(from, index).lastIndexOf("\n") + 1;
        const [line = ""] = text.slice(start, ahead(text, index, 500)).split("\n", 1);
        if (RTL.test(line))
            continue;
        yield ["warn", index, "bidirectional control character outside right-to-left text"];
        break;
    }
    const split = find(SPLIT_WORD, text);
    if (split)
        yield ["warn", split.index, "zero-width character inside a word"];
}
/** Yield offset and label for what Claude Code would run by itself once the skill is installed. */
export function* loadedCode(text) {
    const [from, to] = find(FRONT_MATTER, text)?.indices?.[1] ?? [0, 0];
    const hooks = to ? find(HOOKS, text.slice(0, to), from) : null;
    if (hooks)
        yield [hooks.index, "defines hooks, commands that Claude Code runs by itself if the item is enabled"];
    const injected = ["!`", "`!", "~!"].some((mark) => text.includes(mark)) ? find(INJECTED, text) : null;
    if (injected)
        yield [injected.index, "holds a !`command` that Claude Code runs on loading if the item is enabled"];
}
