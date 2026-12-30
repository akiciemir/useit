import { hash } from "node:crypto";
import { parseMarkdown, SPACE } from "../packages/frontmatter/index.js";
const SPACES = new RegExp(`${SPACE}+`);
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/iu;
const LICENSE_FILE = /^(licen[cs]e|copying|unlicense)([-_.].*)?$/iu;
// A second pattern must follow the first one: one regex with ".*" is quadratic on hostile text.
const LICENSES = [
    ["AGPL-3.0", /gnu affero general public license/],
    ["LGPL-3.0", /gnu lesser general public license version 3/],
    ["GPL-3.0", /gnu general public license version 3/],
    ["GPL-2.0", /gnu general public license version 2/],
    ["Apache-2.0", /apache license,? version 2\.0/],
    ["MPL-2.0", /mozilla public license,? (version|v\.) ?2\.0/],
    ["CC-BY-NC-SA-4.0", /attribution-noncommercial-sharealike 4\.0/],
    ["CC-BY-NC-ND-4.0", /attribution-noncommercial-noderivatives 4\.0/],
    ["CC-BY-NC-4.0", /attribution-noncommercial 4\.0/],
    ["CC-BY-SA-4.0", /attribution-sharealike 4\.0/],
    ["CC-BY-4.0", /attribution 4\.0/],
    ["CC0-1.0", /cc0 1\.0 universal/],
    ["Unlicense", /this is free and unencumbered software/],
    ["MIT-0", /mit no attribution/],
    ["MIT", /permission is hereby granted, free of charge/, /the above copyright notice and this permission notice/],
    ["ISC", /permission to use, copy, modify, and(\/or)? distribute this software for any purpose/],
    ["BSD-3-Clause", /redistribution and use in source and binary forms/, /neither the name/],
    ["BSD-2-Clause", /redistribution and use in source and binary forms/],
];
function flat(text) {
    return text.split(SPACES).filter(Boolean).join(" ").toLowerCase();
}
export function licenseId(text) {
    const line = flat(text);
    for (const [name, first, second] of LICENSES) {
        const match = first.exec(line);
        if (match && (!second || second.test(line.slice(match.index + match[0].length))))
            return name;
    }
    return "";
}
export function isLicenseFile(name) {
    return LICENSE_FILE.test(name);
}
/** Identifies a skill by its text, so copies in other repos are recognised. */
export function digest(text) {
    return hash("sha256", flat(parseMarkdown(text).body), "hex").slice(0, 32);
}
export function decode(data) {
    return data ? data.toString("utf8") : "";
}
export function slug(text) {
    const name = text.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(0, 64).replace(/^[-._]+|[-._]+$/g, "");
    return RESERVED.test(name) ? "" : name;
}
export function safePath(relative) {
    const parts = relative.split("/");
    return parts[0]?.toLowerCase() !== ".git" && parts.every((part) => part !== "" && !/[. ]$/.test(part) && [...part].length <= 120 &&
        !/[<>:"|?*\\\x00-\x1f\x7f\ufffd]/.test(part) && !RESERVED.test(part));
}
export function baseName(path) {
    return path.slice(path.lastIndexOf("/") + 1);
}
export function parentOf(path) {
    return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}
export function depth(path) {
    return path.split("/").length - 1;
}
/** Code point order, as Python sorts. */
export function compareText(a, b) {
    return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
