import { ALIASES, LOANS, STOP, TERMS } from "./terms.js";
const FROM = [..."çğıöşüâîûÇĞİIÖŞÜÂÎÛ"];
const TO = [..."cgiosuaiucgiiosuaiu"];
const FOLD = new Map(FROM.map((char, i) => [char, TO[i] ?? char]));
const FOLD_RE = new RegExp(`[${FROM.join("")}]`, "gu");
const SUFFIX = new RegExp("^(?:l[ae]r|[iu]?m[iu]z|[iu]?n[iu]z|[iu]?m|[iu]n|[yns]?[iu]|[yn]?[ae]|n?[dt][ae]n?|y?l[ae]|ki" +
    "|l[iu][kg]?|s[iu]z|c[iu]|c[ae]|m[ae]k?|m[ae]s|[iu]?yor|[dt][iu]k?|m[iu]s|y?[ae]c[ae][kg]|[iuae]r|y?[ae]bil" +
    "|s[ae]|ken|y?[iu]p|y?[ae]r[ae]k|y?[ae]n|[iu]l|t|[dt][iu]r|s[iu]n|k|n)$");
const MAX_SUFFIX = 6;
const SOFT = new Map([["p", "b"], ["t", "d"], ["k", "g"]]);
// Python's str.split() whitespace: unlike \s it has U+001C-001F and U+0085, and not U+FEFF.
const SPACE = /[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;
const WORDS = /(?:[cf]#|c\+\+|\.net)(?![\p{L}\p{N}_])|[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*/gu;
// Python's str.isdigit(): decimal digits plus superscripts, circled digits and the like.
const DIGITS = /^[\p{Nd}\u{b2}\u{b3}\u{b9}\u{1369}-\u{1371}\u{19da}\u{2070}\u{2074}-\u{2079}\u{2080}-\u{2089}\u{2460}-\u{2468}\u{2474}-\u{247c}\u{2488}-\u{2490}\u{24ea}\u{24f5}-\u{24fd}\u{24ff}\u{2776}-\u{277e}\u{2780}-\u{2788}\u{278a}-\u{2792}\u{10a40}-\u{10a43}\u{10e60}-\u{10e68}\u{11052}-\u{1105a}\u{1f100}-\u{1f10a}]+$/u;
const words = (text) => text.split(SPACE).filter(Boolean);
/** Lower-case to ASCII, so "HIZLI", "hızlı" and "hizli" are one word. */
export function fold(text) {
    return text.replace(FOLD_RE, (char) => FOLD.get(char) ?? char).toLowerCase().replaceAll("\u0307", "");
}
// A repeated group in one regex backtracks exponentially on words like "testininininin...".
function onlySuffixes(word, start) {
    const reached = new Set([start]);
    let last = start;
    for (let end = start + 1; end <= word.length && end - last <= MAX_SUFFIX; end++) {
        for (let begin = Math.max(start, end - MAX_SUFFIX); begin < end; begin++) {
            if (reached.has(begin) && SUFFIX.test(word.slice(begin, end))) {
                reached.add(end);
                last = end;
                break;
            }
        }
    }
    return reached.has(word.length);
}
const TABLE = new Map(words(LOANS).map((word) => [word, [word]]));
for (const line of TERMS.trim().split("\n")) {
    const [stem = "", english = ""] = line.split(":");
    TABLE.set(stem.trim(), english.split("|").map((x) => x.trim()).filter(Boolean));
}
for (const [stem, english] of [...TABLE]) {
    const soft = stem.slice(0, -1) + (SOFT.get(stem.slice(-1)) ?? stem.slice(-1));
    if (!TABLE.has(soft))
        TABLE.set(soft, english);
}
const MAX_STEM = Math.max(...[...TABLE.keys()].map((key) => key.length));
const PAIR_PREFIXES = new Set([...TABLE.keys()].filter((x) => x.includes(" ")).map((x) => x.split(" ")[0] + " "));
const STOP_WORDS = new Set(words(STOP));
/** English terms for one folded Turkish word or phrase; [] for filler, undefined when unknown. */
export function expand(phrase) {
    for (let size = Math.min(phrase.length, MAX_STEM); size > 1; size--) {
        const english = TABLE.get(phrase.slice(0, size));
        if (english && onlySuffixes(phrase, size))
            return english;
    }
    return undefined;
}
function isPath(word) {
    const slashes = word.split("/").length - 1;
    return word.includes("\\") || slashes > 1 || (slashes === 1 && /\.[\p{L}\p{N}_]{1,5}[^\p{L}\p{N}_]*$/u.test(word));
}
function pair(first, second) {
    for (let size = first.length; size > 1; size--) {
        const prefix = first.slice(0, size) + " ";
        if (PAIR_PREFIXES.has(prefix) && onlySuffixes(first, size)) {
            const english = expand(prefix + second);
            if (english?.length)
                return english;
        }
    }
    return undefined;
}
/** Split a query into ideas, each a list of interchangeable search terms. */
export function concepts(text, limit = 16) {
    // 4000 code points, as Python counts them.
    const head = Array.from(text.slice(0, 8000)).slice(0, 4000).join("");
    const kept = words(head).filter((word) => !isPath(word)).join(" ");
    const tokens = fold(kept).replace(/['’][\p{L}\p{N}_]+/gu, "").match(WORDS) ?? [];
    const found = [];
    const seen = new Set();
    for (let i = 0; i < tokens.length && found.length < limit;) {
        const word = tokens[i] ?? "";
        const next = tokens[i + 1];
        let terms = next === undefined ? undefined : pair(word, next);
        i += terms ? 2 : 1;
        terms ??= ALIASES.get(word);
        if (!terms) {
            if (STOP_WORDS.has(word) || [...word].length < 2 || DIGITS.test(word))
                continue;
            const english = expand(word);
            if (english?.length === 0)
                continue;
            terms = [...new Set([word, ...(english ?? [])])];
            if (word.includes("."))
                terms.push(word.replaceAll(".", ""));
        }
        const key = JSON.stringify(terms);
        if (!seen.has(key)) {
            seen.add(key);
            found.push(terms);
        }
    }
    return found;
}
