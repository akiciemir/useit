import { extname } from "node:path";
import { Worker } from "node:worker_threads";
import { ApiError } from "./errors.js";
export const threadUrl = (name) => new URL(`./${name}${extname(import.meta.url)}`, import.meta.url);
/**
 * The catalog in a thread of its own: opening it can wait for minutes while another process rebuilds it, and a scan
 * is long CPU work. The server answers meanwhile, and Ctrl+C works.
 */
export class Catalog {
    #worker;
    #pending = new Map();
    #next = 0;
    #patience;
    constructor(patience) {
        this.#patience = patience;
    }
    call(name, args) {
        const worker = (this.#worker ??= this.#start());
        const id = this.#next++;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.#pending.delete(id);
                reject(new ApiError(503, "catalog-busy", "The catalog does not answer: another program may be rebuilding it. Try again."));
            }, this.#patience);
            this.#pending.set(id, { name, resolve, reject, timer });
            worker.postMessage({ id, name, args, deadline: Date.now() + this.#patience });
        });
    }
    /** Waits for a copy that already runs, so that it does not end half done. */
    async close() {
        while ([...this.#pending.values()].some(({ name }) => name === "enable"))
            await new Promise((resolve) => setTimeout(resolve, 20));
        await this.#worker?.terminate();
    }
    #start() {
        const worker = new Worker(threadUrl("catalog_worker"));
        worker.on("message", ({ id, data, error }) => {
            const entry = this.#take(id);
            if (error)
                entry?.reject(new ApiError(error.status, error.code, error.message, error.extra));
            else
                entry?.resolve(data);
        });
        worker.on("error", (error) => console.error(error));
        worker.on("exit", () => {
            this.#worker = undefined;
            for (const id of [...this.#pending.keys()])
                this.#take(id)?.reject(new ApiError(500, "internal", "The catalog thread ended."));
        });
        return worker;
    }
    #take(id) {
        const entry = this.#pending.get(id);
        clearTimeout(entry?.timer);
        this.#pending.delete(id);
        return entry;
    }
}
