import { createInterface } from "node:readline";
export class Interrupted extends Error {
}
export const out = (text) => void process.stdout.write(`${text}\n`);
export const err = (text) => void process.stderr.write(`${text}\n`);
export function fail(message) {
    err(`useit: ${message}`);
    return 1;
}
export const numberOption = (value, fallback) => typeof value === "string" ? Number(value.replaceAll("_", "")) : fallback;
// Python rounds an exact half to even, toFixed rounds it up.
export function fixed(value, digits) {
    const scaled = value * 10 ** digits;
    const exactHalf = digits === 0 ? value % 1 === 0.5 : Number.isInteger(value * 8) && !Number.isInteger(value * 4);
    if (!exactHalf)
        return value.toFixed(digits);
    const low = Math.floor(scaled);
    return ((low % 2 === 0 ? low : low + 1) / 10 ** digits).toFixed(digits);
}
// A piped answer counts, like Python's input(). Only an empty or closed stdin means no.
export function confirm(question) {
    const terminal = process.stdin.isTTY === true;
    const reader = createInterface({ input: process.stdin, output: process.stdout, terminal });
    return new Promise((resolve, reject) => {
        const interrupt = () => {
            reject(new Interrupted());
            reader.close();
        };
        // A terminal in raw mode reports Ctrl+C on the reader, a pipe as a process signal.
        reader.on("SIGINT", interrupt);
        process.once("SIGINT", interrupt);
        reader.on("close", () => {
            process.off("SIGINT", interrupt);
            resolve(false);
        });
        reader.question(question, (answer) => {
            resolve(["y", "yes", "e", "evet"].includes(answer.trim().toLowerCase()));
            reader.close();
        });
    });
}
