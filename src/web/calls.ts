import { extname } from "node:path";
import { Worker } from "node:worker_threads";
import type { Calls } from "./catalog.ts";
import { ApiError } from "./errors.ts";

export interface Request {
  id: number;
  name: keyof Calls;
  args: unknown;
  deadline: number;
}

interface Reply {
  id: number;
  data?: unknown;
  error?: { status: number; code: string; message: string; extra: Record<string, unknown> };
}

interface Pending {
  name: keyof Calls;
  resolve: (data: never) => void;
  reject: (error: ApiError) => void;
  timer: NodeJS.Timeout;
}

export const threadUrl = (name: string): URL => new URL(`./${name}${extname(import.meta.url)}`, import.meta.url);

/**
 * The catalog in a thread of its own: opening it can wait for minutes while another process rebuilds it, and a scan
 * is long CPU work. The server answers meanwhile, and Ctrl+C works.
 */
export class Catalog {
  #worker: Worker | undefined;
  #pending = new Map<number, Pending>();
  #next = 0;
  #patience: number;

  constructor(patience: number) {
    this.#patience = patience;
  }

  call<Name extends keyof Calls>(name: Name, args: Parameters<Calls[Name]>[1] | undefined): Promise<ReturnType<Calls[Name]>> {
    const worker = (this.#worker ??= this.#start());
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new ApiError(503, "catalog-busy", "The catalog does not answer: another program may be rebuilding it. Try again."));
      }, this.#patience);
      this.#pending.set(id, { name, resolve, reject, timer });
      worker.postMessage({ id, name, args, deadline: Date.now() + this.#patience } satisfies Request);
    });
  }

  /** Waits for a copy that already runs, so that it does not end half done. */
  async close(): Promise<void> {
    while ([...this.#pending.values()].some(({ name }) => name === "enable")) await new Promise((resolve) => setTimeout(resolve, 20));
    await this.#worker?.terminate();
  }

  #start(): Worker {
    const worker = new Worker(threadUrl("catalog_worker"));
    worker.on("message", ({ id, data, error }: Reply) => {
      const entry = this.#take(id);
      if (error) entry?.reject(new ApiError(error.status, error.code, error.message, error.extra));
      else entry?.resolve(data as never);
    });
    worker.on("error", (error) => console.error(error));
    worker.on("exit", () => {
      this.#worker = undefined;
      for (const id of [...this.#pending.keys()]) this.#take(id)?.reject(new ApiError(500, "internal", "The catalog thread ended."));
    });
    return worker;
  }

  #take(id: number): Pending | undefined {
    const entry = this.#pending.get(id);
    clearTimeout(entry?.timer);
    this.#pending.delete(id);
    return entry;
  }
}
