import { Worker } from "node:worker_threads";
import { DownloadError } from "../download/index.js";
import { lock } from "../download/lock.js";
import { threadUrl } from "./calls.js";
import { ApiError } from "./errors.js";
const EMPTY = {
    state: "idle", target: 0, installed: 0, added: 0, reposDone: 0, current: "", skipped: {}, failed: {}, message: "",
};
/** Whether any process downloads now. This takes the lock for a moment, which lock() of a starting download waits out. */
function isLocked() {
    try {
        lock(0)();
        return false;
    }
    catch (error) {
        return error instanceof DownloadError;
    }
}
/** Runs in a thread, because reading ten thousand skills and indexing them blocks for seconds. */
export class Downloads {
    state = EMPTY;
    #worker;
    #ended = Promise.resolve();
    #plans = new Map();
    isRunning() {
        return this.#worker !== undefined || isLocked();
    }
    start(target) {
        if (this.isRunning())
            throw new ApiError(409, "running", "A download is running already.");
        this.state = { ...EMPTY, state: "running", target };
        const worker = new Worker(threadUrl("download_worker"), { workerData: { name: "run", target } });
        this.#worker = worker;
        const fail = (message) => (this.state = { ...this.state, state: "failed", message });
        worker.on("message", (message) => {
            if ("progress" in message)
                this.#take(message.progress, { current: message.current });
            else if ("result" in message)
                this.#take(message.result, { state: "done", message: message.result.stopped });
            else if ("error" in message) {
                if (message.stopped)
                    this.state = { ...this.state, state: "idle", message: "stopped" };
                else
                    fail(message.error);
            }
        });
        worker.on("error", (error) => {
            console.error(error);
            fail(`useit failed (${error.message})`);
        });
        this.#ended = new Promise((resolve) => worker.on("exit", () => {
            this.#worker = undefined;
            if (this.state.state === "running" || this.state.state === "stopping")
                fail("The download ended without a result.");
            resolve(undefined);
        }));
        return this.state;
    }
    stop() {
        if (this.#worker && this.state.state === "running") {
            this.state = { ...this.state, state: "stopping" };
            this.#worker.postMessage("stop");
        }
        return this.state;
    }
    /** Reads the list of skills.sh from the network. Equal requests share one read. */
    plan(target) {
        let work = this.#plans.get(target);
        if (!work) {
            work = this.#readPlan(target).finally(() => this.#plans.delete(target));
            this.#plans.set(target, work);
        }
        return work;
    }
    /** Stops a running download and waits until it has cleaned up. */
    async close() {
        this.stop();
        await this.#ended;
    }
    #take({ installed, added, reposDone, skipped, failed }, more) {
        this.state = { ...this.state, installed, added, reposDone, skipped, failed, ...more };
    }
    #readPlan(target) {
        return new Promise((resolve, reject) => {
            const failed = (message) => reject(new ApiError(502, "plan-failed", message));
            const worker = new Worker(threadUrl("download_worker"), { workerData: { name: "plan", target } });
            // It writes nothing, so the process may end without it.
            worker.unref();
            worker.on("message", (message) => {
                if ("plan" in message)
                    resolve(message.plan);
                else if ("error" in message)
                    failed(message.error);
            });
            worker.on("error", (error) => failed(error.message));
            worker.on("exit", () => failed("The plan ended without a result."));
        });
    }
}
