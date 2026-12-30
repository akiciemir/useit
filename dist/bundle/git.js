// Git and HTTP access to the pinned upstream commits.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const AGENT = { "User-Agent": "useit-bundle-builder" };
function git(folder, args, input) {
    return execFileSync("git", ["-C", folder, ...args], {
        input, stdio: ["pipe", "pipe", "inherit"], maxBuffer: 2 ** 31, windowsHide: true,
    });
}
function run(args, options = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn("git", args, {
            stdio: ["ignore", "pipe", options.quiet ? "ignore" : "inherit"], env: options.env, windowsHide: true,
        });
        const chunks = [];
        child.stdout.on("data", (chunk) => chunks.push(chunk));
        child.on("error", reject);
        child.on("close", (code) => resolve({ code: code ?? 1, out: Buffer.concat(chunks).toString("utf8") }));
    });
}
/** One commit read through a blobless clone, so only the wanted files are downloaded. */
export class Source {
    repo;
    commit;
    dir;
    tree = new Map();
    blobs = new Map();
    constructor(work, repo, commit) {
        this.repo = repo;
        this.commit = commit;
        this.dir = join(work, repo.replaceAll("/", "__"));
    }
    static async open(work, repo, commit) {
        const source = new Source(work, repo, commit);
        if (!existsSync(join(source.dir, "HEAD"))) {
            mkdirSync(source.dir, { recursive: true });
            git(source.dir, ["init", "-q", "--bare"]);
            git(source.dir, ["remote", "add", "origin", `https://github.com/${repo}`]);
            git(source.dir, ["config", "remote.origin.promisor", "true"]);
            git(source.dir, ["config", "remote.origin.partialclonefilter", "blob:none"]);
            const { code } = await run(["-C", source.dir, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit]);
            if (code)
                throw new Error(`git fetch failed for ${repo} at ${commit}`);
        }
        for (const row of git(source.dir, ["ls-tree", "-r", "-z", commit]).toString("utf8").split("\0")) {
            const tab = row.indexOf("\t");
            const [mode, , sha] = row.slice(0, tab).split(" ");
            if ((mode === "100644" || mode === "100755") && sha)
                source.tree.set(row.slice(tab + 1), sha);
        }
        return source;
    }
    sha(path) {
        const sha = this.tree.get(path);
        if (!sha)
            throw new Error(`${this.repo} has no file ${path}`);
        return sha;
    }
    read(paths) {
        const want = [...new Set(paths.map((p) => this.sha(p)))].filter((s) => !this.blobs.has(s)).sort();
        if (want.length) {
            const query = `${want.join("\n")}\n`;
            git(this.dir, ["fetch", "-q", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "--stdin", "origin"], query);
            const out = git(this.dir, ["cat-file", "--batch"], query);
            let pos = 0;
            for (const _ of want) {
                const end = out.indexOf("\n", pos);
                const [sha, , size] = out.toString("utf8", pos, end).split(" ");
                if (!sha || size === undefined)
                    throw new Error(`${this.repo}: blob missing after fetch`);
                this.blobs.set(sha, out.subarray(end + 1, end + 1 + Number(size)));
                pos = end + 2 + Number(size);
            }
        }
        return new Map(paths.map((p) => [p, this.blobs.get(this.sha(p))]));
    }
    file(path) {
        return this.read([path]).get(path);
    }
    folder(folder) {
        return [...this.tree.keys()].filter((p) => p.startsWith(`${folder}/`));
    }
}
export async function head(repo, ref = "HEAD") {
    if (/^[0-9a-f]{40}$/.test(ref))
        return ref;
    const { out } = await run(["ls-remote", `https://github.com/${repo}`, ref, `refs/tags/${ref}^{}`], { quiet: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    const rows = out.split("\n");
    return rows.length > 1 ? rows.at(-2).split("\t")[0] : "";
}
export async function fetchUrl(url) {
    const response = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(60_000) });
    if (response.status === 404)
        return undefined;
    if (!response.ok)
        throw new Error(`HTTP ${response.status} for ${url}`);
    return Buffer.from(await response.arrayBuffer());
}
export function raw(repo, commit, path) {
    const quoted = path.split("/").map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
    return fetchUrl(`https://raw.githubusercontent.com/${repo}/${commit}/${quoted}`);
}
export async function parallel(task, values, width = 8) {
    const results = [];
    let next = 0;
    let failed = false;
    await Promise.all(Array.from({ length: width }, async () => {
        while (!failed && next < values.length) {
            const i = next++;
            try {
                results[i] = await task(values[i]);
            }
            catch (error) {
                failed = true;
                throw error;
            }
        }
    }));
    return results;
}
