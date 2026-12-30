export class ToolError extends Error {
}
/** Cuts by code points, never inside a surrogate pair. Undefined when the text is short enough. */
export function cut(text, max, keep) {
    if (text.length <= max)
        return undefined;
    const points = Array.from(text);
    return points.length <= max ? undefined : points.slice(0, keep).join("");
}
