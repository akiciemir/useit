import { unescape } from "../packages/html-entities/index.js";
import { find, rx } from "./regex.js";
import { ahead, back } from "./text.js";
const r = String.raw;
export const ZERO_WIDTH = r `\u200b\u200c\u200d\u2060-\u2064\u180e\ufeff`;
// Characters that show nothing, control characters, and the mark for bytes that are not UTF-8.
const INVISIBLE_RUN = `[${ZERO_WIDTH}`
    + r `\0-\x08\x0e-\x1f\x7f-\x84\x86-\x9f\u00ad\u061c\u115f\u1160\u17b4\u17b5\u200e\u200f\u202a-\u202e\u2065-\u206f`
    + r `\u3164\ufe00-\ufe0f\uffa0\ufff9-\ufffd\u{1d173}-\u{1d17a}\u{e0000}-\u{e01ef}]+`;
const INVISIBLE = new RegExp(INVISIBLE_RUN, "gu");
const BETWEEN_WORDS = rx(r `\w${INVISIBLE_RUN}\w`.replace(r `\0-`, r `\x00-`));
const MARKS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20f0\ufe20-\ufe2f]+/gu;
const SPACES = rx(r `[^\S\n]{2,}|[^\S\n ]`);
const LOOKALIKES = new Map(Array.from("\u0430\u0435\u043e\u0440\u0441\u0443\u0445\u0456\u0458\u0455\u0501\u04bb\u043a\u051b\u051d\u04cf\u0131\u0261"
    + "\u03bf\u03b1\u03c1\u03bd\u03b9\u03ba\u03c4\u03c5"
    + "\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425\u0406\u0408\u0405"
    + "\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7\u2010\u2012\u2013\u2014\u2212\u2800", (char, i) => [char, ("aeopcyxijsdhkqwlig" + "oapviktu" + "ABEKMHOPCTXIJS" + "ABEZHIKMNOPTYX----- ").charAt(i)]));
const LOOKALIKE = new RegExp(`[${[...LOOKALIKES.keys()].join("")}]`, "gu");
// A backslash, or a backtick or caret after a space, at the end of a line; a pipe or && that is not a table border.
const CONTINUED = rx(r `(?:\\|(?<=\s)[\x60^])[^\S\n]*$|(?:\||&&)[^\S\n]*$`);
const FIRST_VISIBLE = rx(r `(?!\s)[^\n]`);
const LINE_MARKS = rx(r `^[^\S\n]*(?:(?:>|#{1,6}|//|\*)[^\S\n]+|>)+`);
// Both letter cases by hand: this text is not normalized yet, and the dotted and dotless I also become "i" later.
const LETTER = r `a-zA-Z\u0130\u0131\u017f\u212a`;
const BREAK_TAG = rx(r `</?(?:[bB][rR]|[pP]|[dD][iI\u0130\u0131][vV]|[lL][iI\u0130\u0131]|[tT][dD]|[tT][rR]|[hH][rR])\b[^<>\n]{0,100}>`);
const TEXT_MARKS = rx([
    `</?[${LETTER}]`, r `[^<>\n]{0,100}>|<!--[^<>]{0,12}-->|\x60+|~~|(?<!/)\*{1,3}(?=\w)|(?<=[\w.,:;!?'")])\*{1,3}(?!/)`,
    r `|(?<![^\W_])_{1,3}(?=\w)|(?<=\w)_{1,3}(?![^\W_])`,
].join(""));
const LINK = rx(r `\[([^\[\]\n]{1,100})\]\([^()\n]{0,200}\)`);
export const isAscii = (text) => !/[^\0-\x7f]/.test(text);
/** Join continued command lines. Empty lines keep the later line numbers right. */
function joinLines(text) {
    const lines = [];
    let joined = [];
    const source = text.split("\n");
    for (const [i, line] of source.entries()) {
        const end = find(CONTINUED, line, back(line, line.length, 100));
        const after = end && find(FIRST_VISIBLE, source[i + 1] ?? "")?.[0];
        const mark = end?.[0].charAt(0) ?? "";
        if (end && after && !(mark === "|" && after === "|")) {
            joined.push(mark === "|" || mark === "&" ? line : line.slice(0, end.index));
            continue;
        }
        lines.push([...joined, line].join(" "));
        for (const _ of joined)
            lines.push("");
        joined = [];
    }
    return lines.join("\n");
}
/** Return the text as a reader takes it: without Markdown and HTML marks, wrapped commands on one line. */
export function unformatted(text) {
    // Python refuses to read longer numbers, and no honest text holds one.
    if (/&#[0-9]{4301}/.test(text))
        throw new RangeError("character reference is too long");
    return joinLines(unescape(text)).replace(LINE_MARKS, "").replace(BREAK_TAG, " ").replace(LINK, "$1").replace(TEXT_MARKS, "");
}
function normalized(text) {
    // In pieces, because normalizing one long hostile string takes quadratic time.
    const pieces = [];
    for (let from = 0, to = 0; from < text.length; from = to) {
        to = ahead(text, from, 1_000);
        pieces.push(text.slice(from, to).normalize("NFKD"));
    }
    return pieces.join("").replace(MARKS, "").replace(LOOKALIKE, (char) => LOOKALIKES.get(char) ?? char);
}
/** Return the plain spellings a model may read the text as, with the same line numbers. */
export function views(text) {
    const plain = isAscii(text) ? text : normalized(text);
    const spellings = [plain.replace(INVISIBLE, "")];
    if (spellings[0]?.length !== plain.length && find(BETWEEN_WORDS, plain))
        spellings.push(plain.replace(INVISIBLE, " "));
    return spellings.map((spelling) => spelling.replace(SPACES, " "));
}
