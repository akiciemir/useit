import { copyrightLines, licenseBody } from "../bundle/licenses.js";
import { AAS } from "../bundle/lock.js";
import { compare, joinSpaces, sorted, strip } from "../bundle/text.js";
import { urlPath } from "./text.js";
import { slot } from "./types.js";
const RULE = "=".repeat(72);
/** Plain text, so nothing that comes from a license or an author can become markup. */
export function notices(repo, entries) {
    const commit = entries[0].commit;
    const texts = new Map();
    const label = (kind, text) => {
        const key = `${kind} ${joinSpaces(text).toLowerCase()}`;
        let known = texts.get(key);
        if (!known) {
            const same = [...texts.values()].filter(([other]) => other.startsWith(`${kind} `)).length;
            texts.set(key, known = [`${kind} ${same + 1}`, text]);
        }
        return known[0];
    };
    const groups = new Map();
    for (const entry of entries) {
        const { license, terms: [where, text, notice] } = entry.given;
        const own = where.startsWith(`${entry.folder}/`);
        const from = own ? "the license file in each folder below"
            : where.startsWith("https:/") ? where.replace(/^https:\/+/, "https://") : `https://github.com/${repo}/blob/${commit}/${urlPath(where)}`;
        const copyrights = copyrightLines(text);
        const head = [`License: ${license}, from ${from}`, `Text: ${label(`${license} text`, licenseBody(text, license))}`,
            ...(copyrights.length ? copyrights : ["The license file has no copyright line."]),
            ...(strip(notice) ? [`Notice: ${label("NOTICE", strip(notice.replaceAll("\r", "")))}`] : [])].join("\n");
        const lines = groups.get(head) ?? [];
        lines.push(`  ${slot(entry)}${entry.credit ? `\n    Credit: ${entry.credit}` : ""}`);
        groups.set(head, lines);
    }
    const parts = sorted(groups.keys()).map((head) => `${RULE}\n${head}\n\nApplies to:\n${groups.get(head).sort(compare).join("\n")}\n`);
    const bodies = [...texts.values()].sort(([a], [b]) => compare(a, b)).map(([name, text]) => `${RULE}\n${name}\n\n${text}\n`);
    return [
        `Third-party notices for ${repo}`, "",
        `Source: https://github.com/${repo} at commit ${commit}`, "",
        "Changes: each skill was moved to a folder of its own, sorted by topic. Binary and media files, empty files,",
        "very large files, git control files and agent instruction files (such as CLAUDE.md) were left out.",
        "The contents of the copied files were not changed.",
        ...(repo === AAS ? ["Before that, the agentic-awesome-skills project collected these skills and edited some of them."] : []),
        "", ...parts, ...bodies,
    ].join("\n");
}
