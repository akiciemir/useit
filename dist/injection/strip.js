// Characters that show nothing or change the reading direction. A script that needs one keeps it.
const HIDDEN = /[\0-\x08\x0b-\x1f\x7f-\x9f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;
// Line breaks that most programs do not show as one.
const BREAK = /[\x0b\x85\u2028\u2029]/g;
const JOINING = /[\u0600-\u08ff\u0900-\u0dff\u0f00-\u109f\u1780-\u18af\ufb50-\ufdff\ufe70-\ufefc]/u;
const SPACELESS = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/u;
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\u{e007f}]/u;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u;
const FLAG = /\u{1f3f4}[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]{1,6}\u{e007f}/gu;
function needed(char, before, after, line) {
    if (char === "\r" || char === "\f")
        return true;
    if (char === "\u200c")
        return JOINING.test(before) || JOINING.test(after);
    if (char === "\u200d")
        return JOINING.test(before) || (EMOJI.test(before) && EMOJI.test(after));
    if (char === "\u200b")
        return SPACELESS.test(before) || SPACELESS.test(after);
    if (char === "\ufe0e" || char === "\ufe0f")
        return /[\p{Emoji}\p{S}\p{P}]/u.test(before);
    if (char >= "\u180b" && char <= "\u180f")
        return /[\u1820-\u18aa]/u.test(before);
    if (/[\u061c\u200e\u200f\u202a-\u202c\u2066-\u2069]/.test(char))
        return RTL.test(line());
    return /[\u{e0100}-\u{e01ef}]/u.test(char) && /\p{Script=Han}/u.test(before);
}
/** Removes invisible and bidirectional control characters. */
export function strip(raw) {
    const text = raw.replace(BREAK, "\n");
    let removed = 0;
    const flags = new Set();
    for (const { 0: flag, index } of text.matchAll(FLAG))
        for (let i = 2; i < flag.length; i++)
            flags.add(index + i);
    const clean = text.replace(HIDDEN, (char, at) => {
        // A byte order mark at the start is no hidden text.
        if (at === 0 && char === "\ufeff")
            return "";
        const before = Array.from(text.slice(Math.max(0, at - 2), at)).at(-1) ?? "";
        const after = String.fromCodePoint(text.codePointAt(at + char.length) ?? 32);
        const line = () => text.slice(Math.max(text.lastIndexOf("\n", at) + 1, at - 500), at + 500).split("\n", 1)[0] ?? "";
        if (flags.has(at) || needed(char, before, after, line))
            return char;
        removed++;
        return "";
    });
    return { text: clean, removed };
}
