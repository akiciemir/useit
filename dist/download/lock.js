import { closeSync, constants, openSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "../sqlite.js";
import { home } from "../paths.js";
import { DownloadError } from "./settings.js";
// UV_FS_O_EXLOCK of libuv: open the file on Windows without sharing it. Node does not export the name.
const UNSHARED = 0x10000000;
function openAlone(path, waitMs) {
    const end = Date.now() + waitMs;
    for (;;) {
        try {
            return openSync(path, constants.O_RDWR | constants.O_CREAT | UNSHARED);
        }
        catch (error) {
            if (error.code !== "EBUSY" || Date.now() >= end)
                throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
        }
    }
}
/**
 * Both kinds of lock belong to the process, so the system drops them after a crash.
 * The wait outlasts a web page that only checks whether the lock is free.
 */
export function lock(waitMs = 250) {
    const path = join(home(), "download.lock");
    try {
        if (process.platform === "win32") {
            const handle = openAlone(path, waitMs);
            return () => closeSync(handle);
        }
        const conn = new DatabaseSync(path, { timeout: waitMs });
        try {
            conn.exec("BEGIN EXCLUSIVE");
        }
        catch (error) {
            conn.close();
            throw error;
        }
        return () => conn.close();
    }
    catch (error) {
        const { code, errcode } = error;
        if (code === "EBUSY" || errcode === 5)
            throw new DownloadError("another useit download is running");
        throw error;
    }
}
