import { createRequire } from "node:module";
// Node 22 announces node:sqlite on stderr. An import would load it before the filter is in place.
const emitWarning = process.emitWarning;
process.emitWarning = ((warning, ...rest) => {
    if (!String(warning).startsWith("SQLite is an experimental"))
        emitWarning.call(process, warning, ...rest);
});
export const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
process.emitWarning = emitWarning;
