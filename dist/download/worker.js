import { parentPort } from "node:worker_threads";
import { scan } from "../safety/index.js";
parentPort?.on("message", (path) => {
    let risk;
    try {
        risk = scan(path).risk;
    }
    catch (error) {
        if (!(error instanceof Error && "syscall" in error))
            throw error;
        risk = "unusable";
    }
    parentPort?.postMessage(risk);
});
