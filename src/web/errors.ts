export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Fields of the answer beside `error`. */
  readonly extra: Record<string, unknown>;

  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
