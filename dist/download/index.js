import { mkdirSync, mkdtempSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { downloadsDir } from "../paths.js";
import { connect, upsert } from "../store/index.js";
import { syncCategories } from "../categories/sync.js";
import { indexDownloaded, installed } from "./catalog.js";
import { recover, remove } from "./folder.js";
import { findGit } from "./git.js";
import { lock } from "./lock.js";
import { fetchRepo } from "./repo.js";
import { DeadRepo, DownloadError, limits, MAX_FAILURE_STREAK, SCRATCH } from "./settings.js";
import { Shared } from "./shared.js";
import { readSitemaps } from "./sitemap.js";
export { DownloadError };
// Average folder size on disk, used only for the size shown before a download.
const BYTES_PER_SKILL = 45_000;
export async function plan(target = 10000, signal) {
    const { repos, listed } = await readSitemaps(signal);
    const present = installed();
    return {
        target, repos, listed, installed: present,
        estimatedBytes: Math.max(0, target - present) * BYTES_PER_SKILL, destination: downloadsDir(),
    };
}
export async function run({ target = 10000, onProgress, work, signal } = {}) {
    mkdirSync(downloadsDir(), { recursive: true });
    findGit();
    const unlock = lock();
    try {
        recover();
        const result = {
            target, installed: installed(), added: 0, reposDone: 0, skipped: {}, failed: {}, stopped: "",
        };
        try {
            if (result.installed < target)
                await download(work ?? (await plan(target, signal)), result, onProgress, signal);
        }
        finally {
            // Also after an interruption or an error: the catalog must match what is on disk.
            const conn = connect();
            try {
                indexDownloaded(conn);
                syncCategories(conn);
            }
            finally {
                conn.close();
            }
        }
        signal?.throwIfAborted();
        result.installed = installed();
        return result;
    }
    finally {
        unlock();
    }
}
async function download(work, result, onProgress, signal) {
    const stop = new AbortController();
    const shared = new Shared(result.target, signal ? AbortSignal.any([signal, stop.signal]) : stop.signal);
    // Fetched first and alone: until it is back, its skills are not in the total, and others would fill the gap.
    const again = (job) => shared.again.has(job.repo.toLowerCase());
    const todo = work.repos.filter((job) => !shared.finished.has(job.repo.toLowerCase()))
        .sort((a, b) => Number(again(b)) - Number(again(a)));
    const running = new Map();
    const conn = connect();
    let scratch = "";
    let streak = 0;
    try {
        scratch = mkdtempSync(join(downloadsDir(), SCRATCH));
        while (!shared.signal.aborted) {
            while (running.size < limits.workers && !result.stopped && shared.left() > 0 && ![...running.keys()].some(again)) {
                const disk = statfsSync(scratch);
                const job = todo.shift();
                if (disk.bavail * disk.bsize < limits.minFree)
                    result.stopped = "less than 2 GB free on the disk";
                else if (!job)
                    result.stopped = "no repos left to try";
                else {
                    running.set(job, fetchRepo(job, shared, scratch).then((fetched) => ({ job, fetched }), (error) => ({ job, error })));
                }
            }
            if (running.size === 0)
                break;
            const outcome = await Promise.race(running.values());
            const { repo } = outcome.job;
            running.delete(outcome.job);
            let note;
            if ("error" in outcome) {
                const { error } = outcome;
                const reason = (error instanceof Error && (error.message || error.name)) || String(error);
                result.failed[repo] = reason;
                streak = error instanceof DeadRepo ? 0 : streak + 1;
                if (streak >= MAX_FAILURE_STREAK) {
                    result.stopped = `${streak} repos in a row failed, the last with: ${reason}`;
                }
                note = `${repo}: ${reason}`;
            }
            else {
                const { items, skipped } = outcome.fetched;
                streak = 0;
                upsert(conn, items);
                result.reposDone++;
                result.added += items.length;
                for (const [reason, count] of Object.entries(skipped)) {
                    result.skipped[reason] = (result.skipped[reason] ?? 0) + count;
                }
                note = `${repo}: ${items.length} skills`;
            }
            result.installed = shared.total;
            if (!shared.signal.aborted)
                onProgress?.(result, note);
        }
        if (shared.total >= shared.target)
            result.stopped = "";
    }
    finally {
        stop.abort();
        await shared.scanner.close();
        await Promise.all(running.values());
        conn.close();
        if (scratch)
            remove(scratch);
    }
}
