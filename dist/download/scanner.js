import { extname } from "node:path";
import { Worker } from "node:worker_threads";
import { DownloadError, limits } from "./settings.js";
/** The scan is pure CPU work and takes longer than the network, so it gets its own threads. */
export class Scanner {
    #idle = [];
    #busy = new Map();
    #queue = [];
    #closed = false;
    scan(path) {
        return new Promise((resolve, reject) => {
            if (this.#closed)
                return reject(new DownloadError("stopped"));
            this.#queue.push({ path, resolve, reject });
            this.#next();
        });
    }
    async close() {
        this.#closed = true;
        const workers = [...this.#idle, ...this.#busy.keys()];
        const jobs = [...this.#queue, ...[...this.#busy.keys()].map((worker) => this.#release(worker))];
        this.#queue = [];
        for (const job of jobs)
            job?.reject(new DownloadError("stopped"));
        await Promise.all(workers.map((worker) => worker.terminate()));
    }
    #next() {
        while (!this.#closed && this.#queue.length > 0 && this.#busy.size < limits.workers) {
            const worker = this.#idle.pop() ?? this.#start();
            const job = this.#queue.shift();
            // A text that keeps the scan busy for this long is not worth having.
            const timer = setTimeout(() => {
                this.#release(worker)?.resolve("unusable");
                void worker.terminate();
                this.#next();
            }, limits.scanSeconds * 1000);
            this.#busy.set(worker, { job, timer });
            worker.postMessage(job.path);
        }
    }
    #start() {
        const worker = new Worker(new URL(`./worker${extname(import.meta.url)}`, import.meta.url));
        worker.on("message", (verdict) => {
            const job = this.#release(worker);
            if (!job)
                return;
            this.#idle.push(worker);
            job.resolve(verdict);
            this.#next();
        });
        worker.on("error", (error) => {
            this.#release(worker)?.reject(error);
            this.#next();
        });
        return worker;
    }
    #release(worker) {
        const entry = this.#busy.get(worker);
        clearTimeout(entry?.timer);
        this.#busy.delete(worker);
        return entry?.job;
    }
}
