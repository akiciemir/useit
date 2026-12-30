import { Worker } from "node:worker_threads";
import { DownloadError, type Result } from "../download/index.ts";
import { lock } from "../download/lock.ts";
import { threadUrl } from "./calls.ts";
import { ApiError } from "./errors.ts";

export interface Task { name: "plan" | "run"; target: number }

export interface PlanAnswer { listed: number; repos: number; installed: number; estimatedBytes: number; destination: string }

export type Message =
  | { plan: PlanAnswer }
  | { progress: Result; current: string }
  | { result: Result }
  | { error: string; stopped: boolean };

export interface State {
  state: "idle" | "running" | "stopping" | "done" | "failed";
  target: number;
  installed: number;
  added: number;
  reposDone: number;
  /** The repo that was finished last, and what came of it. */
  current: string;
  skipped: Record<string, number>;
  failed: Record<string, string>;
  message: string;
}

const EMPTY: State = {
  state: "idle", target: 0, installed: 0, added: 0, reposDone: 0, current: "", skipped: {}, failed: {}, message: "",
};

/** Whether any process downloads now. This takes the lock for a moment, which lock() of a starting download waits out. */
function isLocked(): boolean {
  try {
    lock(0)();
    return false;
  } catch (error) {
    return error instanceof DownloadError;
  }
}

/** Runs in a thread, because reading ten thousand skills and indexing them blocks for seconds. */
export class Downloads {
  state = EMPTY;
  #worker: Worker | undefined;
  #ended: Promise<unknown> = Promise.resolve();
  #plans = new Map<number, Promise<PlanAnswer>>();

  isRunning(): boolean {
    return this.#worker !== undefined || isLocked();
  }

  start(target: number): State {
    if (this.isRunning()) throw new ApiError(409, "running", "A download is running already.");
    this.state = { ...EMPTY, state: "running", target };
    const worker = new Worker(threadUrl("download_worker"), { workerData: { name: "run", target } satisfies Task });
    this.#worker = worker;
    const fail = (message: string) => (this.state = { ...this.state, state: "failed", message });
    worker.on("message", (message: Message) => {
      if ("progress" in message) this.#take(message.progress, { current: message.current });
      else if ("result" in message) this.#take(message.result, { state: "done", message: message.result.stopped });
      else if ("error" in message) {
        if (message.stopped) this.state = { ...this.state, state: "idle", message: "stopped" };
        else fail(message.error);
      }
    });
    worker.on("error", (error) => {
      console.error(error);
      fail(`useit failed (${error.message})`);
    });
    this.#ended = new Promise((resolve) => worker.on("exit", () => {
      this.#worker = undefined;
      if (this.state.state === "running" || this.state.state === "stopping") fail("The download ended without a result.");
      resolve(undefined);
    }));
    return this.state;
  }

  stop(): State {
    if (this.#worker && this.state.state === "running") {
      this.state = { ...this.state, state: "stopping" };
      this.#worker.postMessage("stop");
    }
    return this.state;
  }

  /** Reads the list of skills.sh from the network. Equal requests share one read. */
  plan(target: number): Promise<PlanAnswer> {
    let work = this.#plans.get(target);
    if (!work) {
      work = this.#readPlan(target).finally(() => this.#plans.delete(target));
      this.#plans.set(target, work);
    }
    return work;
  }

  /** Stops a running download and waits until it has cleaned up. */
  async close(): Promise<void> {
    this.stop();
    await this.#ended;
  }

  #take({ installed, added, reposDone, skipped, failed }: Result, more: Partial<State>): void {
    this.state = { ...this.state, installed, added, reposDone, skipped, failed, ...more };
  }

  #readPlan(target: number): Promise<PlanAnswer> {
    return new Promise((resolve, reject) => {
      const failed = (message: string) => reject(new ApiError(502, "plan-failed", message));
      const worker = new Worker(threadUrl("download_worker"), { workerData: { name: "plan", target } satisfies Task });
      // It writes nothing, so the process may end without it.
      worker.unref();
      worker.on("message", (message: Message) => {
        if ("plan" in message) resolve(message.plan);
        else if ("error" in message) failed(message.error);
      });
      worker.on("error", (error) => failed(error.message));
      worker.on("exit", () => failed("The plan ended without a result."));
    });
  }
}
