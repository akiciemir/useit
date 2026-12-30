#!/usr/bin/env node
export {};
const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
// The search needs FTS5, which the SQLite in Node has since 22.16 and 24.0, but not in 23.
if (major < 22 || major === 23 || (major === 22 && minor < 16)) {
    process.stderr.write(`useit needs Node 22.16+ or 24+, this is ${process.versions.node}\n`);
    process.exit(1);
}
const args = process.argv.slice(2);
try {
    // exitCode, not exit(): pending writes to a pipe must reach the reader.
    if (args.length === 1 && args[0] === "hook") {
        process.exitCode = await (await import("./hook/index.js")).main();
    }
    else {
        process.exitCode = await (await import("./cli.js")).main(args);
    }
}
catch (error) {
    const { CatalogInUse } = await import("./store/index.js");
    const { UnknownCategory } = await import("./categories/index.js");
    const { DownloadError } = await import("./download/index.js");
    if (![CatalogInUse, DownloadError, UnknownCategory].some((known) => error instanceof known))
        throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
}
