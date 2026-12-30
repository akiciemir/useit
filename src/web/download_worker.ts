import { parentPort, workerData } from "node:worker_threads";
import { DownloadError, plan, run } from "../download/index.ts";
import type { Message, Task } from "./downloads.ts";

const { name, target } = workerData as Task;
const post = (message: Message): void => parentPort!.postMessage(message);
const abort = new AbortController();
parentPort!.on("message", () => abort.abort());

try {
  if (name === "plan") {
    const { listed, repos, installed, estimatedBytes, destination } = await plan(target, abort.signal);
    post({ plan: { listed, repos: repos.length, installed, estimatedBytes, destination } });
  } else {
    post({ result: await run({ target, signal: abort.signal, onProgress: (progress, current) => post({ progress, current }) }) });
  }
} catch (error) {
  const known = error instanceof DownloadError || (error instanceof Error && "syscall" in error);
  if (!known && !abort.signal.aborted) console.error(error);
  post({ error: known ? error.message : `useit failed (${(error as Error).message})`, stopped: abort.signal.aborted });
} finally {
  parentPort!.close();
}
