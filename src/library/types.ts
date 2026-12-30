import type { Given } from "../bundle/terms.ts";
import type { Item } from "../types.ts";

export interface Entry {
  item: Item;
  topics: string[];
  commit: string;
  /** Path of the skill folder in its repository, undefined when it was not found there. */
  folder: string | undefined;
  /** Why the files are not in the library, "" when they are. */
  reason: string;
  warnings: string[];
  /** Relative path and content of every file to copy. */
  files: Map<string, string>;
  given: Given | undefined;
  /** What the source says about the author, for the notices. */
  credit: string;
}

export const slot = (entry: Entry): string => `skills/${entry.topics[0]}/${entry.item.id.replaceAll("/", "__")}`;

export function sourceUrl({ item, commit, folder }: Entry, encode: (path: string) => string): string {
  return `https://github.com/${item.repo}/tree/${commit}${folder ? `/${encode(folder)}` : ""}`;
}

export function groupBy<T>(values: Iterable<T>, key: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    const group = groups.get(key(value));
    if (group) group.push(value);
    else groups.set(key(value), [value]);
  }
  return groups;
}
