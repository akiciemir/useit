import { en } from "./en.js";
import { tr } from "./tr.js";
const ERRORS = {
    offline: "offlineText", "bad-token": "tokenText", "catalog-busy": "errorBusy", "not-found": "errorNotFound",
    missing: "errorMissing", blocked: "errorBlocked", "unknown-category": "errorCategory", exists: "errorExists",
    installed: "errorInstalled", "copy-failed": "errorCopy", running: "errorRunning", "plan-failed": "errorPlan",
    "config-failed": "errorConfig",
};
let lang = "en";
export const isLang = (value) => value === "tr" || value === "en";
export function preferredLang(languages) {
    const known = languages.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang);
    return known ?? "en";
}
export const currentLang = () => lang;
export function setLang(value) {
    lang = value;
}
export function t(key, values = {}) {
    return (lang === "tr" ? tr : en)[key].replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}
export const errorText = (code) => t(ERRORS[code] ?? "errorInternal");
export const number = (value) => new Intl.NumberFormat(lang).format(value);
export function bytes(value) {
    if (value < 1000)
        return `${number(value)} B`;
    const [size, unit] = value < 1e6 ? [value / 1e3, "KB"] : value < 1e9 ? [value / 1e6, "MB"] : [value / 1e9, "GB"];
    return `${new Intl.NumberFormat(lang, { maximumFractionDigits: size < 10 ? 1 : 0 }).format(size)} ${unit}`;
}
