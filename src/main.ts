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
    process.exitCode = await (await import("./hook/index.ts")).main();
  } else {
    process.exitCode = await (await import("./cli.ts")).main(args);
  }
} catch (error) {
  const { CatalogInUse } = await import("./store/index.ts");
  const { UnknownCategory } = await import("./categories/index.ts");
  const { DownloadError } = await import("./download/index.ts");
  if (![CatalogInUse, DownloadError, UnknownCategory].some((known) => error instanceof known)) throw error;
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
}
