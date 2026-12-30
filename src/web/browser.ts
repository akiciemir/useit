import { spawn } from "node:child_process";
import { join } from "node:path";

/** Opens the default browser without a shell. When that fails, the user still has the printed address. */
export function openBrowser(url: string): void {
  const [program, ...args]: [string, ...string[]] =
    process.platform === "win32"
      // With its full path, because Windows looks for a bare name in the current folder first.
      ? [join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", url]
      : [process.platform === "darwin" ? "/usr/bin/open" : "xdg-open", url];
  try {
    const child = spawn(program, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // the same as the error event
  }
}
