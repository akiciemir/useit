import { confirm, err, fail, fixed, Interrupted, numberOption, out } from "./io.js";
const STOPPED_DOWNLOAD = "\nStopped. Run the same command again to continue.";
export async function runDownload(values) {
    const download = await import("../download/index.js");
    const target = numberOption(values.target, 10000);
    const abort = new AbortController();
    // plan() takes no signal and writes nothing, so leaving at once is safe there.
    const leave = () => {
        err(STOPPED_DOWNLOAD);
        process.exit(130);
    };
    const stop = () => abort.abort();
    process.once("SIGINT", leave);
    try {
        const plan = await download.plan(target);
        process.off("SIGINT", leave);
        out(`Skills wanted:   ${plan.target} (${plan.installed} already downloaded)\n` +
            `Candidates:      ${plan.listed} listed on skills.sh, in ${plan.repos.length} GitHub repos\n` +
            `Estimated size:  about ${fixed(plan.estimatedBytes / 1e6, 0)} MB\n` +
            `Destination:     ${plan.destination}\n` +
            "Third-party content: every skill is scanned first, and keeps the license of its author.");
        if (values["dry-run"])
            return 0;
        const done = plan.installed >= plan.target;
        if (!done && !values.yes && !(await confirm("Download now? [y/N] "))) {
            out("Nothing was downloaded.");
            return 0;
        }
        process.once("SIGINT", stop);
        const result = await download.run({
            target,
            work: plan,
            signal: abort.signal,
            onProgress: done ? undefined : (r, repo) => out(`${r.installed}/${r.target}  ${repo}`),
        });
        if (abort.signal.aborted)
            throw new Interrupted();
        if (done) {
            // The run above repaired the catalog after a killed run.
            out("Nothing to do.");
            return 0;
        }
        out(`${result.installed} skills on disk, ${result.added} new, from ${result.reposDone} repos.`);
        const skipped = Object.entries(result.skipped);
        if (skipped.length > 0)
            out("Not kept: " + skipped.map(([reason, count]) => `${count} ${reason}`).join(", "));
        const failed = Object.keys(result.failed).length;
        if (failed > 0)
            out(`Failed repos: ${failed}`);
        if (result.stopped)
            return fail(`stopped before the target: ${result.stopped}`);
        return 0;
    }
    catch (error) {
        if (abort.signal.aborted || error instanceof Interrupted) {
            err(STOPPED_DOWNLOAD);
            return 130;
        }
        if (error instanceof download.DownloadError || (error instanceof Error && "syscall" in error))
            return fail(error.message);
        throw error;
    }
    finally {
        process.off("SIGINT", leave);
        process.off("SIGINT", stop);
    }
}
