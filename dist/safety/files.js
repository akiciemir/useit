import { closeSync, lstatSync, openSync, opendirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
export const MAX_FILES = 300;
const MAX_DIRS = 1000;
export function isLink(path, info) {
    // Node reports symlinks and junctions as links, but a mounted volume as a plain folder on another device.
    return info.isSymbolicLink() || (process.platform === "win32" && info.isDirectory() && statSync(path).dev !== info.dev);
}
/** List files and links below root without following links. */
export function listFiles(root) {
    const files = [];
    const links = [];
    const pending = [root];
    let seen = 0;
    for (let folder = pending.pop(); folder !== undefined; folder = pending.pop()) {
        if (++seen > MAX_DIRS)
            return { files, links, complete: false };
        const entries = opendirSync(folder);
        try {
            for (let entry = entries.readSync(); entry; entry = entries.readSync()) {
                const path = join(folder, entry.name);
                const info = lstatSync(path);
                if (isLink(path, info))
                    links.push(path);
                else if (info.isDirectory())
                    pending.push(path);
                else if (info.isFile())
                    files.push(path);
                if (files.length + links.length > MAX_FILES * 10)
                    return { files, links, complete: false };
            }
        }
        finally {
            entries.closeSync();
        }
    }
    return { files, links, complete: true };
}
/** Read up to `limit` bytes. Return undefined when `skip` rejects the first 4 KB. */
export function readStart(path, limit, skip) {
    const file = openSync(path, "r");
    try {
        const data = Buffer.alloc(limit);
        const fill = (from, to) => {
            while (from < to) {
                const count = readSync(file, data, from, to - from, null);
                if (!count)
                    break;
                from += count;
            }
            return from;
        };
        const head = fill(0, Math.min(4096, data.length));
        if (skip(data.subarray(0, head)))
            return undefined;
        return data.subarray(0, fill(head, data.length));
    }
    finally {
        closeSync(file);
    }
}
