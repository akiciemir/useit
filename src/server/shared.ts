export class ToolError extends Error {}

export type Args = Record<string, unknown>;

/** Cuts by code points, never inside a surrogate pair. Undefined when the text is short enough. */
export function cut(text: string, max: number, keep: number): string | undefined {
  if (text.length <= max) return undefined;
  const points = Array.from(text);
  return points.length <= max ? undefined : points.slice(0, keep).join("");
}
