import { joinSpaces } from "../bundle/text.ts";

/** One line without control, format or private characters, so nothing hidden survives. */
export function plain(text: string, limit = 160): string {
  const chars = [...joinSpaces(text.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " "))];
  return chars.length > limit ? `${chars.slice(0, limit - 3).join("").trimEnd()}...` : chars.join("");
}

/** Third-party text for a Markdown table: no markup, HTML, link, mention or emoji code can form. */
export function escapeMarkdown(text: string, limit?: number): string {
  return plain(text, limit)
    .replace(/[\\`*_{}[\]<>#!|&~:@$"]/g, (char) => `&#${char.charCodeAt(0)};`)
    // GitHub makes links and emoji after it has decoded the entities, so those need an invisible break.
    .replace(/www\./gi, (www) => `${www.slice(0, 3)}&#8203;.`)
    .replace(/&#(?:58|64);(?=\S)/g, "$&&#8203;");
}

export const urlPath = (path: string): string =>
  path.split("/").map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
