import type { DatabaseSync } from "node:sqlite";
import { isMainThread, Worker, workerData } from "node:worker_threads";

import { countCategories, findGroup, readGroups, UnknownCategory } from "./categories/index.ts";
import { indexAll } from "./local.ts";
import { serveStdio, type ToolResult } from "./packages/mcp/index.ts";
import { loadTool } from "./server/load.ts";
import { searchTool } from "./server/search.ts";
import { ToolError, type Args } from "./server/shared.ts";
import { CatalogInUse, connect, isCorrupt, stats } from "./store/index.ts";

export const SERVER_INFO = { name: "useit", version: "0.1.0" };
const INSTRUCTIONS =
  "Catalog of skills and agents for coding work. Before a task, call useit_search with English keywords, " +
  "then useit_load the best match and follow it.";
const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const TOOLS = [
  {
    name: "useit_search",
    description:
      "Find skills and agents for a task. Use 2 to 6 English keywords, for example " +
      "'react performance' or 'postgres schema migration'. Returns ids for useit_load.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "English keywords for the task" },
        kind: { type: "string", enum: ["skill", "agent"], description: "Only this kind" },
        category: { type: "string", description: "Only this group or topic id, from useit_categories" },
        limit: { type: "integer", minimum: 1, maximum: 25, default: 8 },
      },
      required: ["query"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "useit_load",
    description: "Load the full instructions of one skill or agent by its id from useit_search.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Id exactly as useit_search returned it" } },
      required: ["id"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "useit_categories",
    description: "List the category groups, or the topics of one group, with item counts.",
    inputSchema: { type: "object", properties: { group: { type: "string" } } },
    annotations: READ_ONLY,
  },
  {
    name: "useit_status",
    description: "Show how many skills and agents the catalog holds, by origin, kind and risk.",
    inputSchema: { type: "object", additionalProperties: false },
    annotations: READ_ONLY,
  },
];

function categoriesTool(conn: DatabaseSync, { group }: Args): string {
  if (group !== undefined && group !== null && typeof group !== "string") throw new ToolError("group must be a string.");
  const counts = countCategories(conn);
  const line = (id: string, about: string) => `- ${id} (${counts.get(id) ?? 0}): ${about}`;
  if (!group) return readGroups().map(({ id, en }) => line(id, en)).join("\n");
  return findGroup(group).topics.map(({ id, covers }) => line(id, covers)).join("\n");
}

const HANDLERS: Record<string, (conn: DatabaseSync, args: Args) => string> = {
  useit_search: searchTool,
  useit_load: loadTool,
  useit_categories: categoriesTool,
  useit_status: (conn) => JSON.stringify(stats(conn), null, 2),
};

let catalog: DatabaseSync | undefined;

function run(name: string, args: Args): string {
  const handler = HANDLERS[name]!;
  catalog ??= connect();
  try {
    return handler(catalog, args);
  } catch (error) {
    if (!isCorrupt(error)) throw error;
    catalog.close();
    catalog = undefined;
    catalog = connect();
    return handler(catalog, args);
  }
}

function callTool(name: string, args: Args): ToolResult {
  try {
    return { text: run(name, args), isError: false };
  } catch (error) {
    if (error instanceof ToolError || error instanceof CatalogInUse || error instanceof UnknownCategory) {
      return { text: error.message, isError: true };
    }
    console.error(error);
    // The message can hold file names or text of a third party. It is in the log of the server.
    const { code, name } = error as NodeJS.ErrnoException;
    return { text: `useit failed (${code ?? name}). Continue without it.`, isError: true };
  }
}

const INDEX = "useit-index";

function index(): void {
  try {
    const conn = connect();
    try {
      indexAll(conn);
    } finally {
      conn.close();
    }
  } catch (error) {
    console.error(error instanceof CatalogInUse ? error.message : error);
  }
}

// Indexing is synchronous, so it gets a thread: initialize and ping are answered while it runs.
// Unreferenced: a closed stdin ends the process without waiting for it.
export function startIndexing(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const worker = new Worker(new URL(import.meta.url), { workerData: INDEX });
      worker.on("error", (error) => console.error(error));
      worker.on("exit", () => resolve());
      worker.unref();
    } catch (error) {
      console.error(error);
      resolve();
    }
  });
}

// A tool call waits for the first indexing, but not for ever. The timer also keeps the process alive meanwhile.
async function settled(work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([work, new Promise<void>((resolve) => (timer = setTimeout(resolve, 30_000)))]);
  clearTimeout(timer);
}

export async function serve(): Promise<void> {
  const indexing = startIndexing();
  await serveStdio({
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
    tools: TOOLS,
    callTool: async (name, args) => {
      await settled(indexing);
      return callTool(name, args);
    },
  });
}

if (!isMainThread && workerData === INDEX) index();
