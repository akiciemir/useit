import { err, fail, numberOption, out, type Values } from "./io.ts";

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

export async function runWeb(values: Values): Promise<number> {
  const { start } = await import("../web/server.ts");
  const port = values.port === undefined ? undefined : numberOption(values.port, 0);
  let server;
  try {
    server = await start({ port });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "EADDRINUSE") return fail(`port ${port} is in use, choose another one with --port`);
    if (code === "EACCES") return fail(`port ${port} is not allowed, choose another one with --port`);
    throw error;
  }
  // Listeners stay on until the end: a second Ctrl+C must not cut the cleanup short.
  const stopped = new Promise<void>((resolve) => SIGNALS.forEach((signal) => process.on(signal, () => resolve())));
  out(`useit runs at ${server.url}\nThis address gives access to useit, so do not share it. Press Ctrl+C to stop.`);
  if (!values["no-open"]) (await import("../web/browser.ts")).openBrowser(server.openUrl);
  await stopped;
  err("Stopping...");
  await server.close();
  return 0;
}
