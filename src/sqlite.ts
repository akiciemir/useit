import { createRequire } from "node:module";
import type { DatabaseSync as Connection } from "node:sqlite";

// Node 22 announces node:sqlite on stderr. An import would load it before the filter is in place.
const emitWarning = process.emitWarning;
process.emitWarning = ((warning: string | Error, ...rest: never[]) => {
  if (!String(warning).startsWith("SQLite is an experimental")) emitWarning.call(process, warning, ...rest);
}) as typeof process.emitWarning;

export const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
export type DatabaseSync = Connection;

process.emitWarning = emitWarning;
