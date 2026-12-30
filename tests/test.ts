import { readdirSync } from "node:fs";

const skip = new Set(["test.ts", "helpers.ts"]);
const files = readdirSync(import.meta.dirname).filter((name) => name.endsWith(".ts") && !skip.has(name));
// Loaded together so that every module is evaluated before the first test runs.
await Promise.all(files.sort().map((name) => import(`./${name}`)));
