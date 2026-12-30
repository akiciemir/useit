import { err, fail, numberOption, out } from "./io.js";
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
export async function runWeb(values) {
    const { start } = await import("../web/server.js");
    const port = values.port === undefined ? undefined : numberOption(values.port, 0);
    let server;
    try {
        server = await start({ port });
    }
    catch (error) {
        const { code } = error;
        if (code === "EADDRINUSE")
            return fail(`port ${port} is in use, choose another one with --port`);
        if (code === "EACCES")
            return fail(`port ${port} is not allowed, choose another one with --port`);
        throw error;
    }
    // Listeners stay on until the end: a second Ctrl+C must not cut the cleanup short.
    const stopped = new Promise((resolve) => SIGNALS.forEach((signal) => process.on(signal, () => resolve())));
    out(`useit runs at ${server.url}\nThis address gives access to useit, so do not share it. Press Ctrl+C to stop.`);
    if (!values["no-open"])
        (await import("../web/browser.js")).openBrowser(server.openUrl);
    await stopped;
    err("Stopping...");
    await server.close();
    return 0;
}
