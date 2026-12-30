import { extname } from "node:path";
import { Worker } from "node:worker_threads";
import type { Risk } from "../types.ts";
import { DownloadError, limits } from "./settings.ts";

export type Verdict = Risk | "unusable";

interface Job {
  path: string;
  resolve: (verdict: Verdict) => void;
  reject: (error: unknown) => void;
}

/** The scan is pure CPU work and takes longer than the network, so it gets its own threads. */
export class Scanner {
  #idle: Worker[] = [];
  #busy = new Map<Worker, { job: Job; timer: NodeJS.Timeout }>();
  #queue: Job[] = [];
  #closed = false;

  scan(path: string): Promise<Verdict> {
    return new Promise((resolve, reject) => {
      if (this.#closed) return reject(new DownloadError("stopped"));
      this.#queue.push({ path, resolve, reject });
      this.#next();
    });
  }

  async close(): Promise<void> {
    this.#closed = true;
    const workers = [...this.#idle, ...this.#busy.keys()];
    const jobs = [...this.#queue, ...[...this.#busy.keys()].map((worker) => this.#release(worker))];
    this.#queue = [];
    for (const job of jobs) job?.reject(new DownloadError("stopped"));
    await Promise.all(workers.map((worker) => worker.terminate()));
  }

  #next(): void {
    while (!this.#closed && this.#queue.length > 0 && this.#busy.size < limits.workers) {
      const worker = this.#idle.pop() ?? this.#start();
      const job = this.#queue.shift()!;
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

  #start(): Worker {
    const worker = new Worker(new URL(`./worker${extname(import.meta.url)}`, import.meta.url));
    worker.on("message", (verdict: Verdict) => {
      const job = this.#release(worker);
      if (!job) return;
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

  #release(worker: Worker): Job | undefined {
    const entry = this.#busy.get(worker);
    clearTimeout(entry?.timer);
    this.#busy.delete(worker);
    return entry?.job;
  }
}
