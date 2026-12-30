// Rebuild bundled/ and THIRD_PARTY_NOTICES.md from the commits pinned in sources.lock.json.
//   node src/bundle/main.ts                build from the lock
//   node src/bundle/main.ts --refresh      pin the newest upstream commits first, then build
//   --root DIR  folder that holds the lock and receives the output (default: the repository)
//   --work DIR  keep downloads here instead of a temporary folder
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Builder } from "./builder.js";
import { dumps, refresh } from "./lock.js";
import { writeOutput } from "./notices.js";
import { build } from "./sources.js";
import { compare, sorted } from "./text.js";
const remove = (path) => rmSync(path, { recursive: true, force: true, maxRetries: 3 });
// The old bundle is moved aside, not deleted, until the new one is in place.
export function swap(fresh, target, old) {
    const had = existsSync(target);
    if (had) {
        remove(old);
        renameSync(target, old);
    }
    try {
        renameSync(fresh, target);
    }
    catch (error) {
        if (had)
            renameSync(old, target);
        throw error;
    }
    remove(old);
}
export async function run(root, work, refreshLock) {
    const lockFile = join(root, "sources.lock.json");
    let lock = (existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : {});
    if (refreshLock) {
        lock = await refresh(lock, work);
        writeFileSync(lockFile, `${dumps(lock)}\n`);
    }
    const fresh = join(root, ".bundled.new");
    remove(fresh);
    mkdirSync(fresh);
    const builder = new Builder(lock, fresh);
    await build(builder, work);
    writeOutput(builder, fresh, join(root, "THIRD_PARTY_NOTICES.md"));
    swap(fresh, join(root, "bundled"), join(root, ".bundled.old"));
    return builder;
}
function tally(values) {
    const counts = new Map();
    for (const value of values)
        counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts];
}
function report(builder, root, work) {
    for (const [key, count] of tally(builder.items.map(([i]) => `${i.kind}\t${i.repo}`)).sort(([a], [b]) => compare(a, b))) {
        const [kind, repo] = key.split("\t");
        console.log(`${kind.padEnd(6)}${String(count).padStart(6)}  ${repo}`);
    }
    for (const why of sorted(builder.skipped.keys())) {
        console.log(`skipped ${String(builder.skipped.get(why).length).padStart(5)}  ${why}`);
    }
    console.log("risk", Object.fromEntries(tally(builder.items.map(([i]) => i.risk))));
    const bundled = join(root, "bundled");
    const bytes = readdirSync(bundled, { recursive: true, encoding: "utf8" })
        .map((f) => statSync(join(bundled, f))).reduce((sum, s) => sum + (s.isFile() ? s.size : 0), 0);
    console.log("bytes", bytes);
    if (work) {
        const warn = Object.fromEntries(builder.items.filter(([, r]) => r.risk === "warn").map(([i, r]) => [i.id, r.reasons]));
        writeFileSync(join(work, "report.json"), JSON.stringify({ skipped: Object.fromEntries(builder.skipped), warn }, null, 1));
    }
}
export async function main(argv = process.argv.slice(2)) {
    const { values } = parseArgs({
        args: argv,
        options: { refresh: { type: "boolean", default: false }, work: { type: "string" }, root: { type: "string" } },
    });
    const root = values.root ? resolve(values.root) : fileURLToPath(new URL("../../", import.meta.url));
    const work = values.work ? resolve(values.work) : mkdtempSync(join(tmpdir(), "useit-bundle-"));
    if (values.work)
        mkdirSync(work, { recursive: true });
    try {
        report(await run(root, work, values.refresh), root, values.work ? work : undefined);
    }
    finally {
        if (!values.work) {
            try {
                remove(work);
            }
            catch {
                console.error(`could not remove ${work}`);
            }
        }
    }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    await main();
