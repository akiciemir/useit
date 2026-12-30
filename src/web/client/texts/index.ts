import { en, type Texts } from "./en.ts";
import { tr } from "./tr.ts";

export type Lang = "tr" | "en";
export type Key = keyof Texts;

const ERRORS: Record<string, Key> = {
  offline: "offlineText", "bad-token": "tokenText", "catalog-busy": "errorBusy", "not-found": "errorNotFound",
  missing: "errorMissing", blocked: "errorBlocked", "unknown-category": "errorCategory", exists: "errorExists",
  installed: "errorInstalled", "copy-failed": "errorCopy", running: "errorRunning", "plan-failed": "errorPlan",
  "config-failed": "errorConfig",
};

let lang: Lang = "en";

export const isLang = (value: unknown): value is Lang => value === "tr" || value === "en";

export function preferredLang(languages: readonly string[]): Lang {
  const known = languages.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang);
  return known ?? "en";
}

export const currentLang = (): Lang => lang;

export function setLang(value: Lang): void {
  lang = value;
}

export function t(key: Key, values: Record<string, string> = {}): string {
  return (lang === "tr" ? tr : en)[key].replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

export const errorText = (code: string): string => t(ERRORS[code] ?? "errorInternal");

export const number = (value: number): string => new Intl.NumberFormat(lang).format(value);

export function bytes(value: number): string {
  if (value < 1000) return `${number(value)} B`;
  const [size, unit] = value < 1e6 ? [value / 1e3, "KB"] : value < 1e9 ? [value / 1e6, "MB"] : [value / 1e9, "GB"];
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: size < 10 ? 1 : 0 }).format(size)} ${unit}`;
}
