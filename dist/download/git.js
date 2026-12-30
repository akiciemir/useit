import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { remove } from "./folder.js";
import { DeadRepo, DownloadError, limits, MAX_FILE, RateLimited, REPO } from "./settings.js";
const WINDOWS = process.platform === "win32";
const MAX_OUTPUT = 1_000_000_000;
const MAX_MESSAGE = 65_536;
const FOREIGN = new Set([
    "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE",
]);
const DEAD = /could not read Username|repository.* not found|repository has been disabled|DMCA|returned error: (404|451)/i;
const LIMITED = /returned error: (429|403)|rate limit|too many requests/i;
/** Git ran and refused, without a more precise reason. */
class GitFailed extends DownloadError {
}
/** A thread has a copy of the variables, in which "Path" and "PATH" are two names on Windows too. */
function variable(name) {
    const key = WINDOWS ? Object.keys(process.env).find((each) => each.toUpperCase() === name.toUpperCase()) : name;
    return key && process.env[key];
}
/** The full path of git: a bare name would also run a git.exe from the current folder on Windows. */
export function findGit() {
    for (const entry of (variable("PATH") ?? "").split(delimiter)) {
        const folder = entry.replaceAll('"', "");
        if (!isAbsolute(folder))
            continue;
        const path = join(folder, WINDOWS ? "git.exe" : "git");
        try {
            accessSync(path, constants.X_OK);
            if (statSync(path).isFile())
                return path;
        }
        catch {
            // Not in this folder.
        }
    }
    throw new DownloadError("git is needed for the download and was not found on PATH");
}
function environment() {
    const kept = Object.entries(process.env).filter(([name]) => !FOREIGN.has(name.toUpperCase()));
    return {
        ...Object.fromEntries(kept),
        GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "",
        GIT_NO_LAZY_FETCH: "1", LC_ALL: "C",
    };
}
// The empty credential helper keeps the user's GitHub login out of these requests.
// Without the noop negotiation git reports HEAD as complete and GitHub sends no blobs.
const OPTIONS = [
    "-c", "credential.helper=", "-c", "fetch.negotiationAlgorithm=noop", "-c", "maintenance.auto=false",
    "-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60",
];
function kill(child) {
    // On Windows a killed git leaves its network helper running.
    if (WINDOWS && child.pid) {
        const taskkill = join(variable("SystemRoot") ?? "C:\\Windows", "System32", "taskkill.exe");
        spawnSync(taskkill, ["/T", "/F", "/PID", String(child.pid)], { windowsHide: true, stdio: "ignore" });
    }
    child.kill();
    child.stdout?.destroy();
    child.stderr?.destroy();
}
function failure(message, code) {
    if (DEAD.test(message))
        return new DeadRepo("repo is gone, private or disabled");
    if (LIMITED.test(message))
        return new RateLimited("GitHub is limiting requests");
    const last = message.trim().split(/[\r\n]+/).at(-1) || `git exit code ${code}`;
    // A URL rewritten by the user's git config can hold a token.
    return new GitFailed([...last.replace(/\/\/[^/@\s]+@/g, "//")].slice(0, 200).join(""));
}
export function git(args, signal, stdin = "") {
    return new Promise((resolve, reject) => {
        if (signal.aborted)
            return reject(new DownloadError("stopped"));
        const child = spawn(findGit(), [...OPTIONS, ...args], { env: environment(), windowsHide: true });
        const output = [];
        let size = 0;
        let message = "";
        let ended;
        const end = (reason) => {
            if (ended)
                return;
            ended = new DownloadError(reason);
            kill(child);
        };
        const abort = () => end("stopped");
        const timer = setTimeout(end, limits.gitSeconds * 1000, `git took more than ${limits.gitSeconds} seconds`);
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
        };
        signal.addEventListener("abort", abort);
        child.stdout.on("data", (chunk) => {
            output.push(chunk);
            size += chunk.length;
            if (size > MAX_OUTPUT)
                end("the repo is too large");
        });
        child.stderr.setEncoding("utf8").on("data", (chunk) => {
            message = (message + chunk).slice(-MAX_MESSAGE);
        });
        // Git may exit without reading all of its input; the exit code tells what happened.
        child.stdin.on("error", () => { });
        child.on("error", (error) => {
            finish();
            reject(new DownloadError(error.message));
        });
        child.on("close", (code) => {
            finish();
            if (ended)
                reject(ended);
            else if (code === 0)
                resolve(Buffer.concat(output));
            else
                reject(failure(message, code));
        });
        child.stdin.end(stdin);
    });
}
async function networkGit(args, signal, stdin = "", clear) {
    for (const pause of [...limits.backoffSeconds, undefined]) {
        try {
            await git(args, signal, stdin);
            return;
        }
        catch (error) {
            if (!(error instanceof RateLimited) || pause === undefined)
                throw error;
            await sleep(pause * 1000, undefined, { signal });
        }
        if (clear)
            remove(clear);
    }
}
/** Fetch the newest commit without any file content. Returns its id and the blob id of every plain file. */
export async function openRepo(repo, clone, signal) {
    if (!REPO.test(repo))
        throw new DeadRepo("not a valid repo name");
    await networkGit(["clone", "-q", "--bare", "--depth=1", "--filter=blob:none", "--", `https://github.com/${repo}.git`, clone], signal, "", clone);
    let commit;
    try {
        commit = (await git(["-C", clone, "rev-parse", "--verify", "HEAD"], signal)).toString("latin1").trim();
    }
    catch (error) {
        throw error instanceof GitFailed ? new DeadRepo("empty repo") : error;
    }
    const files = new Map();
    for (const line of (await git(["-C", clone, "ls-tree", "-rz", "HEAD"], signal)).toString("utf8").split("\0")) {
        // Neither symlinks nor submodules.
        const match = /^100(?:644|755) \w+ (\w+)\t/.exec(line);
        if (match)
            files.set(line.slice(match[0].length), match[1]);
    }
    return { commit, files };
}
/** Fetch the blobs in one request and read them. Blobs over the size limit are left out. */
export async function readBlobs(clone, oids, signal) {
    const found = new Map();
    const order = [...new Set(oids)].sort();
    if (order.length === 0)
        return found;
    await networkGit(["-C", clone, "fetch", "-q", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "--stdin", "origin"], signal, order.join("\n") + "\n");
    const headers = (await git(["-C", clone, "cat-file", "--batch-check"], signal, order.join("\n") + "\n"))
        .toString("latin1").split("\n").slice(0, -1);
    if (headers.length !== order.length)
        throw new DownloadError("git cat-file stopped early");
    const wanted = [];
    order.forEach((oid, i) => {
        const header = headers[i];
        const [name, type, size] = header.split(" ");
        if (name !== oid)
            throw new DownloadError("git cat-file stopped early");
        if (type !== "missing" && Number(size) <= MAX_FILE)
            wanted.push({ oid, header, size: Number(size) });
    });
    if (wanted.length === 0)
        return found;
    const data = await git(["-C", clone, "cat-file", "--batch"], signal, wanted.map((w) => w.oid).join("\n") + "\n");
    let at = 0;
    for (const { oid, header, size } of wanted) {
        const start = at + header.length + 1;
        at = start + size + 1;
        if (at > data.length || data.toString("latin1", start - header.length - 1, start) !== header + "\n") {
            throw new DownloadError("git cat-file stopped early");
        }
        found.set(oid, data.subarray(start, start + size));
    }
    return found;
}
