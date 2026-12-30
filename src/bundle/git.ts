// Git and HTTP access to the pinned upstream commits.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const AGENT = { "User-Agent": "useit-bundle-builder" };

function git(folder: string, args: string[], input?: string): Buffer {
  return execFileSync("git", ["-C", folder, ...args], {
    input, stdio: ["pipe", "pipe", "inherit"], maxBuffer: 2 ** 31, windowsHide: true,
  });
}

function run(args: string[], options: { quiet?: boolean; env?: NodeJS.ProcessEnv } = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      stdio: ["ignore", "pipe", options.quiet ? "ignore" : "inherit"], env: options.env, windowsHide: true,
    });
    const chunks: Buffer[] = [];
    child.stdout!.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, out: Buffer.concat(chunks).toString("utf8") }));
  });
}

/** One commit read through a blobless clone, so only the wanted files are downloaded. */
export class Source {
  readonly repo: string;
  readonly commit: string;
  readonly dir: string;
  readonly tree = new Map<string, string>();
  private readonly blobs = new Map<string, Buffer>();

  private constructor(work: string, repo: string, commit: string) {
    this.repo = repo;
    this.commit = commit;
    this.dir = join(work, repo.replaceAll("/", "__"));
  }

  static async open(work: string, repo: string, commit: string): Promise<Source> {
    const source = new Source(work, repo, commit);
    if (!existsSync(join(source.dir, "HEAD"))) {
      mkdirSync(source.dir, { recursive: true });
      git(source.dir, ["init", "-q", "--bare"]);
      git(source.dir, ["remote", "add", "origin", `https://github.com/${repo}`]);
      git(source.dir, ["config", "remote.origin.promisor", "true"]);
      git(source.dir, ["config", "remote.origin.partialclonefilter", "blob:none"]);
      const { code } = await run(["-C", source.dir, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit]);
      if (code) throw new Error(`git fetch failed for ${repo} at ${commit}`);
    }
    for (const row of git(source.dir, ["ls-tree", "-r", "-z", commit]).toString("utf8").split("\0")) {
      const tab = row.indexOf("\t");
      const [mode, , sha] = row.slice(0, tab).split(" ");
      if ((mode === "100644" || mode === "100755") && sha) source.tree.set(row.slice(tab + 1), sha);
    }
    return source;
  }

  private sha(path: string): string {
    const sha = this.tree.get(path);
    if (!sha) throw new Error(`${this.repo} has no file ${path}`);
    return sha;
  }

  read(paths: string[]): Map<string, Buffer> {
    const want = [...new Set(paths.map((p) => this.sha(p)))].filter((s) => !this.blobs.has(s)).sort();
    if (want.length) {
      const query = `${want.join("\n")}\n`;
      git(this.dir, ["fetch", "-q", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "--stdin", "origin"], query);
      const out = git(this.dir, ["cat-file", "--batch"], query);
      let pos = 0;
      for (const _ of want) {
        const end = out.indexOf("\n", pos);
        const [sha, , size] = out.toString("utf8", pos, end).split(" ");
        if (!sha || size === undefined) throw new Error(`${this.repo}: blob missing after fetch`);
        this.blobs.set(sha, out.subarray(end + 1, end + 1 + Number(size)));
        pos = end + 2 + Number(size);
      }
    }
    return new Map(paths.map((p) => [p, this.blobs.get(this.sha(p))!]));
  }

  file(path: string): Buffer {
    return this.read([path]).get(path)!;
  }

  folder(folder: string): string[] {
    return [...this.tree.keys()].filter((p) => p.startsWith(`${folder}/`));
  }
}

export async function head(repo: string, ref = "HEAD"): Promise<string> {
  if (/^[0-9a-f]{40}$/.test(ref)) return ref;
  const { out } = await run(["ls-remote", `https://github.com/${repo}`, ref, `refs/tags/${ref}^{}`],
    { quiet: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  const rows = out.split("\n");
  return rows.length > 1 ? rows.at(-2)!.split("\t")[0]! : "";
}

export async function fetchUrl(url: string): Promise<Buffer | undefined> {
  const response = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(60_000) });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

export function raw(repo: string, commit: string, path: string): Promise<Buffer | undefined> {
  const quoted = path.split("/").map((part) =>
    encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
  return fetchUrl(`https://raw.githubusercontent.com/${repo}/${commit}/${quoted}`);
}

export async function parallel<T, R>(task: (value: T) => Promise<R>, values: readonly T[], width = 8): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  let failed = false;
  await Promise.all(Array.from({ length: width }, async () => {
    while (!failed && next < values.length) {
      const i = next++;
      try {
        results[i] = await task(values[i]!);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }));
  return results;
}
