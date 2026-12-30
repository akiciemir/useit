// Python string behavior the bundle has to reproduce byte for byte.
export const WS = "[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const SPACES = new RegExp(`${WS}+`, "u");
const START = new RegExp(`^${WS}+`, "u");
const SPACE = new RegExp(`^${WS}$`, "u");
export const split = (text) => text.split(SPACES).filter(Boolean);
export const joinSpaces = (text) => split(text).join(" ");
export function rstrip(text) {
    let end = text.length;
    while (end && SPACE.test(text.charAt(end - 1)))
        end--;
    return text.slice(0, end);
}
export const strip = (text) => rstrip(text.replace(START, ""));
export function stripChars(text, chars) {
    let start = 0;
    let end = text.length;
    while (start < end && chars.includes(text.charAt(start)))
        start++;
    while (end > start && chars.includes(text.charAt(end - 1)))
        end--;
    return text.slice(start, end);
}
export function splitLines(text) {
    const lines = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
    if (lines.at(-1) === "")
        lines.pop();
    return lines;
}
export function length(text) {
    let count = 0;
    for (const _ of text)
        count++;
    return count;
}
// Python orders strings by code point, JavaScript by UTF-16 unit.
export function compare(a, b) {
    for (let i = 0; i < a.length && i < b.length;) {
        const x = a.codePointAt(i);
        const y = b.codePointAt(i);
        if (x !== y)
            return x - y;
        i += x > 0xffff ? 2 : 1;
    }
    return a.length - b.length;
}
export const sorted = (values) => [...values].sort(compare);
