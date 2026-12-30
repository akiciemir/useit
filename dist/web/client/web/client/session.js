import { isLang, preferredLang } from "./texts/index.js";
const THEMES = ["system", "light", "dark"];
/** Takes the token out of the address bar before anything else reads the address. */
export function takeToken() {
    const token = /^#token=([\w-]+)/.exec(location.hash)?.[1];
    if (!token)
        return false;
    sessionStorage.setItem("useit.token", token);
    history.replaceState(null, "", `${location.pathname}#/`);
    return true;
}
export const readToken = () => sessionStorage.getItem("useit.token") ?? "";
export function readLang() {
    const saved = localStorage.getItem("useit.lang");
    return isLang(saved) ? saved : preferredLang(navigator.languages);
}
export const saveLang = (lang) => localStorage.setItem("useit.lang", lang);
export function readTheme() {
    const saved = localStorage.getItem("useit.theme");
    return THEMES.find((theme) => theme === saved) ?? "system";
}
export function applyTheme(theme) {
    localStorage.setItem("useit.theme", theme);
    if (theme === "system")
        delete document.documentElement.dataset["theme"];
    else
        document.documentElement.dataset["theme"] = theme;
}
export const nextTheme = (theme) => THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
