import { readToken } from "./session.ts";

export class ApiError extends Error {
  readonly code: string;
  readonly warnings: string[];

  constructor(code: string, message = "", warnings: string[] = []) {
    super(message);
    this.code = code;
    this.warnings = warnings;
  }
}

/** Codes that concern the whole page, not one request. */
export const isLost = (error: unknown): error is ApiError =>
  error instanceof ApiError && (error.code === "offline" || error.code === "bad-token");

export const isAbort = (error: unknown): boolean => error instanceof Error && error.name === "AbortError";

let report: (lost: ApiError | undefined) => void = () => {};

export function onConnection(listener: (lost: ApiError | undefined) => void): void {
  report = listener;
}

export async function call<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  try {
    const answer = await send<T>(path, options);
    report(undefined);
    return answer;
  } catch (error) {
    if (isLost(error)) report(error);
    else if (error instanceof ApiError) report(undefined);
    throw error;
  }
}

async function send<T>(path: string, { method = "GET", body, signal }: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const token = readToken();
  if (!token) throw new ApiError("bad-token");
  const headers: Record<string, string> = { "X-Useit-Token": token };
  const init: RequestInit = { method, headers };
  if (signal) init.signal = signal;
  if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body ?? {});
  }
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(`/api/${path}`, init);
    answer = await response.json().catch(() => undefined);
  } catch (error) {
    throw isAbort(error) ? error : new ApiError("offline");
  }
  if (response.ok && answer !== undefined) return answer as T;
  signal?.throwIfAborted();
  const { error, warnings } = (answer ?? {}) as { error?: { code?: string; message?: string }; warnings?: string[] };
  throw new ApiError(response.status === 401 ? "bad-token" : error?.code ?? "internal", error?.message, warnings);
}
