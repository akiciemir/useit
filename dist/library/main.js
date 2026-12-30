// Sort the downloaded skills into a repository of their own.
//   node src/library/main.ts --out DIR [--work DIR]
//   --out DIR   an empty folder or an earlier library; receives skills/, index/, notices/ and the pinned license files
//   --work DIR  keep the git data here instead of a temporary folder
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { select } from "./select.js";
import { groupBy } from "./types.js";
import { claim, lost, writeLibrary } from "./write.js";
export async function build(out, work) {
    claim(out);
    mkdirSync(work, { recursive: true });
    const selection = await select(work, join(out, "licenses.lock.json"));
    writeLibrary(out, selection.entries);
    return selection;
}
async function main() {
    const { values } = parseArgs({ options: { out: { type: "string" }, work: { type: "string" } } });
    if (!values.out)
        throw new Error("--out DIR is missing");
    const out = resolve(values.out);
    const work = values.work ? resolve(values.work) : mkdtempSync(join(tmpdir(), "useit-library-"));
    try {
        const { entries, blocked, secrets } = await build(out, work);
        const reasons = groupBy(entries, (entry) => entry.reason || "with files");
        for (const [reason, list] of reasons)
            console.log(`${String(list.length).padStart(6)}  ${reason}`);
        console.log(`${String(blocked.length).padStart(6)}  blocked by the scanner`);
        const missing = lost(out, entries);
        if (missing.length)
            console.log("missing after the copy:", missing);
        if (values.work)
            writeFileSync(join(work, "library.json"), JSON.stringify({ blocked, secrets, missing }, null, 1));
    }
    finally {
        if (!values.work)
            rmSync(work, { recursive: true, force: true, maxRetries: 3 });
    }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    await main();
