const WORD = String.raw `\p{L}\p{N}_`;
const SPACE = String.raw `\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000`;
const BEFORE = `(?<![${WORD}])`;
const AFTER = `(?![${WORD}])`;
// Negated classes inside a class cannot be translated one by one.
const CLASSES = {
    [String.raw `[^\S\n]`]: `[${SPACE.replace("-\\r", "\\v-\\r")}]`,
    [String.raw `[^\S\n ]`]: `[${SPACE.replace("-\\r", "\\v-\\r").replace("\\x20", "\\x1f")}]`,
    [String.raw `[^\W_]`]: String.raw `[\p{L}\p{N}]`,
};
function escape(name, inClass, next, afterWord) {
    if (name === "w")
        return inClass ? WORD : `[${WORD}]`;
    if (name === "s")
        return inClass ? SPACE : `[${SPACE}]`;
    if (name === "d")
        return String.raw `\p{Nd}`;
    if (name === "b" && !inClass) {
        if (/\w/.test(next))
            return BEFORE;
        return afterWord ? AFTER : `(?:${BEFORE}(?=[${WORD}])|(?<=[${WORD}])${AFTER})`;
    }
    if (/[a-zA-Z]/.test(name) && !/[nprtux]/.test(name))
        throw new SyntaxError(`\\${name} has no translation`);
    return `\\${name}`;
}
/**
 * Compile a pattern in which \w \s \d \b cover Unicode, ^ and $ stand at every "\n" and at no other line
 * separator, and . is any character but "\n". JavaScript's own versions miss text that a reader still sees.
 */
export function rx(source, flags = "") {
    let out = "";
    let inClass = false;
    let afterWord = false;
    for (let i = 0; i < source.length; i++) {
        const char = source.charAt(i);
        const known = inClass || char !== "[" ? undefined : Object.keys(CLASSES).find((name) => source.startsWith(name, i));
        if (known) {
            out += CLASSES[known];
            i += known.length - 1;
        }
        else if (char === "\\") {
            i += 1;
            out += escape(source.charAt(i), inClass, source.charAt(i + 1), afterWord);
        }
        else if (inClass) {
            out += char;
            inClass = char !== "]";
        }
        else {
            inClass = char === "[";
            out += char === "^" ? String.raw `(?<![^\n])` : char === "$" ? String.raw `(?![^\n])` : char === "." ? String.raw `[^\n]` : char;
            afterWord = /\w/.test(char);
            continue;
        }
        afterWord = false;
    }
    return new RegExp(out, `gu${flags}`);
}
/** First match at or after an offset. Text before the offset still counts for lookbehinds. */
export function find(regex, text, from = 0) {
    regex.lastIndex = from;
    return regex.exec(text);
}
export function* matches(regex, text) {
    let match = find(regex, text);
    while (match) {
        yield match;
        match = find(regex, text, match.index + match[0].length);
    }
}
