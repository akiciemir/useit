import { parentPort } from "node:worker_threads";
import { scan } from "../safety/index.ts";

parentPort?.on("message", (path: string) => {
  let risk: string;
  try {
    risk = scan(path).risk;
  } catch (error) {
    if (!(error instanceof Error && "syscall" in error)) throw error;
    risk = "unusable";
  }
  parentPort?.postMessage(risk);
});
