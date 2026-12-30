import { isLang, preferredLang, type Lang } from "./texts/index.ts";

export type Theme = "system" | "light" | "dark";

const THEMES: Theme[] = ["system", "light", "dark"];

/** Takes the token out of the address bar before anything else reads the address. */
export function takeToken(): boolean {
  const token = /^#token=([\w-]+)/.exec(location.hash)?.[1];
  if (!token) return false;
  sessionStorage.setItem("useit.token", token);
  history.replaceState(null, "", `${location.pathname}#/`);
  return true;
}

export const readToken = (): string => sessionStorage.getItem("useit.token") ?? "";

export function readLang(): Lang {
  const saved = localStorage.getItem("useit.lang");
  return isLang(saved) ? saved : preferredLang(navigator.languages);
}

export const saveLang = (lang: Lang): void => localStorage.setItem("useit.lang", lang);

export function readTheme(): Theme {
  const saved = localStorage.getItem("useit.theme");
  return THEMES.find((theme) => theme === saved) ?? "system";
}

export function applyTheme(theme: Theme): void {
  localStorage.setItem("useit.theme", theme);
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
}

export const nextTheme = (theme: Theme): Theme => THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
