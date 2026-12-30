import { NAMES as FIRST } from "./names-1.js";
import { NAMES as SECOND } from "./names-2.js";
import { NAMES as THIRD } from "./names-3.js";
// The names that HTML also accepts without the closing semicolon.
const OPEN = new Set(`
AElig AMP Aacute Acirc Agrave Aring Atilde Auml COPY Ccedil ETH Eacute Ecirc Egrave Euml GT Iacute Icirc Igrave Iuml LT Ntilde Oacute Ocirc Ograve
Oslash Otilde Ouml QUOT REG THORN Uacute Ucirc Ugrave Uuml Yacute aacute acirc acute aelig agrave amp aring atilde auml brvbar ccedil cedil cent copy
curren deg divide eacute ecirc egrave eth euml frac12 frac14 frac34 gt iacute icirc iexcl igrave iquest iuml laquo lt macr micro middot nbsp not ntilde
oacute ocirc ograve ordf ordm oslash otilde ouml para plusmn pound quot raquo reg sect shy sup1 sup2 sup3 szlig thorn times uacute ucirc ugrave uml
uuml yacute yen yuml`.trim().split(/\s+/));
// What browsers show for the numbers 0x80 to 0x9f.
const WINDOWS_1252 = "\u20ac\x81\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\x8d\u017d\x8f"
    + "\x90\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\x9d\u017e\u0178";
const REFERENCE = /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/gu;
let names;
function named() {
    if (names)
        return names;
    names = new Map();
    for (const entry of `${FIRST}${SECOND}${THIRD}`.trim().split(/\s+/)) {
        const [codes = "", list = ""] = entry.split("=");
        const value = String.fromCodePoint(...codes.split(".").map((code) => parseInt(code, 16)));
        for (const name of list.split(",")) {
            names.set(`${name};`, value);
            if (OPEN.has(name))
                names.set(name, value);
        }
    }
    return names;
}
function numeric(code) {
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
        return "\ufffd";
    if (code >= 0x80 && code <= 0x9f)
        return WINDOWS_1252.charAt(code - 0x80);
    const dropped = (code < 0x20 && !(code >= 9 && code <= 13 && code !== 11)) || code === 0x7f
        || (code >= 0xfdd0 && code <= 0xfdef) || (code & 0xfffe) === 0xfffe;
    return dropped ? "" : String.fromCodePoint(code);
}
/** Decode every numeric and named character reference the way HTML5 does. */
export function unescape(text) {
    if (!text.includes("&"))
        return text;
    return text.replace(REFERENCE, (whole, body) => {
        if (body.startsWith("#")) {
            return numeric(/^#x/i.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10));
        }
        const table = named();
        for (let end = body.length; end > 1; end--) {
            const value = table.get(body.slice(0, end));
            if (value !== undefined)
                return value + body.slice(end);
        }
        return whole;
    });
}
