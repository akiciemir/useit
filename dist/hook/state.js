import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, } from "node:fs";
import { home } from "../paths.js";
const KEEP_MS = 2 * 86_400_000;
const STATE_FILE = /^[\w-]{1,100}\.(?:json|[0-9a-f]{16}(?:\.tmp)?)$/;
export function decode(data) {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
}
function readConfig() {
    try {
        return JSON.parse(decode(readFileSync(`${home()}/config.json`))) ?? {};
    }
    catch {
        return {};
    }
}
export function readMode() {
    const { mode } = readConfig();
    return mode === "suggest" || mode === "off" ? mode : "enforce";
}
/** A setting of its own: whoever silences the skill hints with "mode" still wants this check. */
export function readInjection() {
    return readConfig().injection === "off" ? "off" : "warn";
}
/** Changes these settings and keeps every other field. Throws when the file is there but cannot be read as an object. */
export function writeConfig(changes) {
    let path = `${home()}/config.json`;
    let old = {};
    try {
        // The file can be a link into a folder of dotfiles: a rename would replace the link.
        path = realpathSync(path);
        old = JSON.parse(decode(readFileSync(path)));
    }
    catch (error) {
        if (error.code !== "ENOENT")
            throw error;
        mkdirSync(home(), { recursive: true });
    }
    if (typeof old !== "object" || old === null || Array.isArray(old))
        throw new SyntaxError("config.json does not hold an object");
    const draft = `${path}.${process.pid}.tmp`;
    try {
        writeFileSync(draft, `${JSON.stringify({ ...old, ...changes }, null, 2)}\n`);
        retry(() => renameSync(draft, path));
        if (existsSync(draft))
            throw Object.assign(new Error("config.json is in use"), { code: "EBUSY" });
    }
    finally {
        rmSync(draft, { force: true });
    }
}
export function arm(session, reason) {
    const folder = stateDir();
    mkdirSync(folder, { recursive: true });
    const cutoff = Date.now() - KEEP_MS;
    for (const name of readdirSync(folder)) {
        if (!STATE_FILE.test(name))
            continue;
        try {
            const path = `${folder}/${name}`;
            if (statSync(path).mtimeMs < cutoff)
                unlinkSync(path);
        }
        catch {
            // Another hook may have removed or opened it.
        }
    }
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString("hex");
    const draft = `${folder}/${session}.${token}.tmp`;
    writeFileSync(draft, JSON.stringify({ token, reason }));
    retry(() => renameSync(draft, `${folder}/${session}.json`));
}
export function disarm(session) {
    retry(() => unlinkSync(`${stateDir()}/${session}.json`));
}
/** Settles the open prompt of the session. Returns its reason to exactly one caller, undefined to all others. */
export function settle(session) {
    try {
        const state = JSON.parse(decode(readFileSync(`${stateDir()}/${session}.json`)));
        if (typeof state.token !== "string" || typeof state.reason !== "string")
            return undefined;
        // Parallel calls all reach this point. Exclusive creation lets exactly one of them settle the prompt.
        closeSync(openSync(`${stateDir()}/${session}.${state.token}`, "wx"));
        return state.reason;
    }
    catch {
        return undefined;
    }
}
function stateDir() {
    // Not path.join(): it collapses "..", which is wrong behind a symlink.
    return `${home()}/hook-state`;
}
// Windows refuses to replace or delete a file while a parallel hook has it open.
function retry(action) {
    for (let attempt = 0; attempt < 20; attempt++) {
        try {
            return action();
        }
        catch (error) {
            const code = error.code ?? "";
            if (code === "ENOENT")
                return;
            if (!["EPERM", "EACCES", "EBUSY"].includes(code))
                throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
        }
    }
}
