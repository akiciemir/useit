import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bundledDir } from "../paths.ts";
import { type Manifest, manifests } from "./catalog.ts";
import { Scanner } from "./scanner.ts";
import { FULL_REPOS } from "./settings.ts";
import { digest } from "./text.ts";

/** Counts and content hashes that all repos share, so copies across repos count once. */
export class Shared {
  readonly target: number;
  readonly signal: AbortSignal;
  readonly scanner = new Scanner();
  /** Repos that need no further visit. */
  readonly finished = new Set<string>();
  /** Finished repos that hold skills the bundle had when they were fetched and has no more. */
  readonly again = new Set<string>();
  /** Ids and content hashes of the bundled items. */
  readonly bundled = new Set<string>();
  total = 0;
  #reserved = 0;
  #hashes = new Set<string>();

  constructor(target: number, signal: AbortSignal) {
    this.target = target;
    this.signal = signal;
    this.#readBundled();
    for (const manifest of manifests()) {
      if (!manifest.complete) continue;
      const repo = manifest.repo.toLowerCase();
      if (this.#isOutdated(manifest)) {
        this.again.add(repo);
        continue;
      }
      this.finished.add(repo);
      this.keep(manifest);
    }
  }

  #isOutdated({ repo, bundled }: Manifest): boolean {
    // An unreadable bundle says nothing about what it held.
    if (this.bundled.size === 0) return false;
    // Older manifests do not name what was left out. The bundle has dropped skills of this one repo since then.
    if (!bundled) return repo.toLowerCase() === FULL_REPOS[0]!.toLowerCase();
    return bundled.some((key) => !this.bundled.has(key));
  }

  /** Count a repo that stays on disk as it is. */
  keep(manifest: Manifest): void {
    this.total += manifest.items.length;
    for (const hash of manifest.hashes) this.#hashes.add(hash);
  }

  #readBundled(): void {
    const folder = bundledDir();
    let list: { id?: unknown; path?: unknown }[];
    try {
      list = JSON.parse(readFileSync(join(folder, "index.json"), "utf8"));
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (typeof item?.id !== "string" || typeof item.path !== "string") continue;
      this.bundled.add(item.id.toLowerCase());
      try {
        this.bundled.add(digest(readFileSync(join(folder, item.path), "utf8")));
      } catch {
        // The id alone still keeps the copy out.
      }
    }
  }

  left(): number {
    return this.target - this.total - this.#reserved;
  }

  claim(hash: string, id: string, whole = false): "" | "copy" | "full" {
    if (this.#hashes.has(hash) || this.bundled.has(hash) || this.bundled.has(id.toLowerCase())) return "copy";
    if (!whole && this.left() <= 0) return "full";
    this.#hashes.add(hash);
    this.#reserved++;
    return "";
  }

  settle(claimed: number, kept: number, forget: Iterable<string> = []): void {
    this.#reserved -= claimed;
    this.total += kept;
    for (const hash of forget) this.#hashes.delete(hash);
  }
}
