import { readdirSync } from "node:fs";
import { join } from "node:path";

export const root = join(import.meta.dirname, "..");

export function walk(folder: string): string[] {
  return readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

/** As much of the DOM as the page uses to build nodes. */
export class FakeNode {
  tag: string;
  data: string;
  attributes: Record<string, string> = {};
  children: FakeNode[] = [];
  listeners: Record<string, (event: unknown) => void> = {};

  constructor(tag: string, data = "") {
    this.tag = tag;
    this.data = data;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  addEventListener(name: string, listener: (event: unknown) => void): void {
    this.listeners[name] = listener;
  }

  append(...nodes: (FakeNode | string)[]): void {
    for (const node of nodes) this.children.push(typeof node === "string" ? new FakeNode("#text", node) : node);
  }

  get textContent(): string {
    return this.data + this.children.map((child) => child.textContent).join("");
  }

  all(): FakeNode[] {
    return [this, ...this.children.flatMap((child) => child.all())];
  }
}

export const fakeDocument = {
  createElement: (tag: string) => new FakeNode(tag),
  createElementNS: (_space: string, tag: string) => new FakeNode(tag),
  createTextNode: (text: string) => new FakeNode("#text", text),
};
