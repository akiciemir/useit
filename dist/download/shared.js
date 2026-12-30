import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bundledDir } from "../paths.js";
import { manifests } from "./catalog.js";
import { Scanner } from "./scanner.js";
import { FULL_REPOS } from "./settings.js";
import { digest } from "./text.js";
/** Counts and content hashes that all repos share, so copies across repos count once. */
export class Shared {
    target;
    signal;
    scanner = new Scanner();
    /** Repos that need no further visit. */
    finished = new Set();
    /** Finished repos that hold skills the bundle had when they were fetched and has no more. */
    again = new Set();
    /** Ids and content hashes of the bundled items. */
    bundled = new Set();
    total = 0;
    #reserved = 0;
    #hashes = new Set();
    constructor(target, signal) {
        this.target = target;
        this.signal = signal;
        this.#readBundled();
        for (const manifest of manifests()) {
            if (!manifest.complete)
                continue;
            const repo = manifest.repo.toLowerCase();
            if (this.#isOutdated(manifest)) {
                this.again.add(repo);
                continue;
            }
            this.finished.add(repo);
            this.keep(manifest);
        }
    }
    #isOutdated({ repo, bundled }) {
        // An unreadable bundle says nothing about what it held.
        if (this.bundled.size === 0)
            return false;
        // Older manifests do not name what was left out. The bundle has dropped skills of this one repo since then.
        if (!bundled)
            return repo.toLowerCase() === FULL_REPOS[0].toLowerCase();
        return bundled.some((key) => !this.bundled.has(key));
    }
    /** Count a repo that stays on disk as it is. */
    keep(manifest) {
        this.total += manifest.items.length;
        for (const hash of manifest.hashes)
            this.#hashes.add(hash);
    }
    #readBundled() {
        const folder = bundledDir();
        let list;
        try {
            list = JSON.parse(readFileSync(join(folder, "index.json"), "utf8"));
        }
        catch {
            return;
        }
        if (!Array.isArray(list))
            return;
        for (const item of list) {
            if (typeof item?.id !== "string" || typeof item.path !== "string")
                continue;
            this.bundled.add(item.id.toLowerCase());
            try {
                this.bundled.add(digest(readFileSync(join(folder, item.path), "utf8")));
            }
            catch {
                // The id alone still keeps the copy out.
            }
        }
    }
    left() {
        return this.target - this.total - this.#reserved;
    }
    claim(hash, id, whole = false) {
        if (this.#hashes.has(hash) || this.bundled.has(hash) || this.bundled.has(id.toLowerCase()))
            return "copy";
        if (!whole && this.left() <= 0)
            return "full";
        this.#hashes.add(hash);
        this.#reserved++;
        return "";
    }
    settle(claimed, kept, forget = []) {
        this.#reserved -= claimed;
        this.total += kept;
        for (const hash of forget)
            this.#hashes.delete(hash);
    }
}
