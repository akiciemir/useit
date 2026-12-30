import { readToken } from "./session.js";
export class ApiError extends Error {
    code;
    warnings;
    constructor(code, message = "", warnings = []) {
        super(message);
        this.code = code;
        this.warnings = warnings;
    }
}
/** Codes that concern the whole page, not one request. */
export const isLost = (error) => error instanceof ApiError && (error.code === "offline" || error.code === "bad-token");
export const isAbort = (error) => error instanceof Error && error.name === "AbortError";
let report = () => { };
export function onConnection(listener) {
    report = listener;
}
export async function call(path, options = {}) {
    try {
        const answer = await send(path, options);
        report(undefined);
        return answer;
    }
    catch (error) {
        if (isLost(error))
            report(error);
        else if (error instanceof ApiError)
            report(undefined);
        throw error;
    }
}
async function send(path, { method = "GET", body, signal }) {
    const token = readToken();
    if (!token)
        throw new ApiError("bad-token");
    const headers = { "X-Useit-Token": token };
    const init = { method, headers };
    if (signal)
        init.signal = signal;
    if (method !== "GET") {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body ?? {});
    }
    let response;
    let answer;
    try {
        response = await fetch(`/api/${path}`, init);
        answer = await response.json().catch(() => undefined);
    }
    catch (error) {
        throw isAbort(error) ? error : new ApiError("offline");
    }
    if (response.ok && answer !== undefined)
        return answer;
    signal?.throwIfAborted();
    const { error, warnings } = (answer ?? {});
    throw new ApiError(response.status === 401 ? "bad-token" : error?.code ?? "internal", error?.message, warnings);
}
