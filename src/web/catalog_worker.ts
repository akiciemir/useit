import type { DatabaseSync } from "node:sqlite";
import { parentPort } from "node:worker_threads";
import { UnknownCategory } from "../categories/index.ts";
import { CatalogInUse, connect, isBusy, isCorrupt } from "../store/index.ts";
import { calls } from "./catalog.ts";
import { ApiError } from "./errors.ts";
import type { Request } from "./calls.ts";

let conn: DatabaseSync | undefined;

function run({ name, args, deadline }: Request): unknown {
  for (let attempt = 0; ; attempt++) {
    try {
      conn ??= connect();
      // The caller has an error by now, so nothing may happen any more.
      if (Date.now() > deadline) return undefined;
      return (calls[name] as (conn: DatabaseSync, args: unknown) => unknown)(conn, args);
    } catch (error) {
      if (!isCorrupt(error) || attempt > 0) throw error;
      conn?.close();
      conn = undefined;
    }
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof UnknownCategory) return new ApiError(400, "unknown-category", error.message);
  if (error instanceof CatalogInUse) return new ApiError(503, "catalog-busy", error.message);
  if (isBusy(error)) return new ApiError(503, "catalog-busy", "Another program is changing the catalog. Try again.");
  console.error(error);
  const { code, name } = error as NodeJS.ErrnoException;
  return new ApiError(500, "internal", `useit failed (${code ?? name}).`);
}

parentPort?.on("message", (request: Request) => {
  try {
    parentPort!.postMessage({ id: request.id, data: run(request) });
  } catch (error) {
    // An error loses its own fields on the way to another thread.
    const { status, code, message, extra } = toApiError(error);
    parentPort!.postMessage({ id: request.id, error: { status, code, message, extra } });
  }
});
