import { onConnection } from "./api.js";
import { fill, h, icon } from "./dom.js";
import { browseHash, NO_FILTERS, parseRoute } from "./route.js";
import { applyTheme, nextTheme, readLang, readTheme, saveLang, takeToken } from "./session.js";
import { currentLang, setLang, t } from "./texts/index.js";
import { createBrowse } from "./views/browse.js";
import { createDownload } from "./views/download.js";
import { createIndexing } from "./views/indexing.js";
import { createSettings } from "./views/settings.js";
const SEARCH_DELAY_MS = 150;
const THEME_TEXT = { system: "themeSystem", light: "themeLight", dark: "themeDark" };
const MENU = [["browse", "#/"], ["download", "#/download"], ["settings", "#/settings"]];
let route;
let view;
let browse;
let lost = "";
let typing;
/** The last list, so that "Browse" leads back to it. */
let lastList = "#/";
let main;
let notice;
let search;
let clear;
let menu;
const toSearch = () => {
    search.focus();
    search.select();
};
function setQuery(q, delay) {
    clear.hidden = !search.value;
    clearTimeout(typing);
    typing = setTimeout(() => {
        typing = undefined;
        if (q === route.q && route.view === "browse")
            return;
        const hash = browseHash({ ...(route.view === "browse" ? route : NO_FILTERS), q, page: 1 });
        // One step in the history per search, not one per letter.
        if (route.view !== "browse" || !route.q || !q || route.id)
            location.hash = hash;
        else {
            history.replaceState(null, "", hash);
            show();
        }
    }, delay);
}
function buildShell() {
    const langButton = h("button", { type: "button", class: "text-button", lang: currentLang() === "tr" ? "en" : "tr", "aria-label": t("switchLang"), click: () => {
            saveLang(currentLang() === "tr" ? "en" : "tr");
            start();
            document.querySelector(".tools button")?.focus();
        } }, currentLang() === "tr" ? "EN" : "TR");
    const themeButton = h("button", { type: "button", class: "text-button", click: () => {
            applyTheme(nextTheme(readTheme()));
            drawTheme();
        } });
    const drawTheme = () => {
        const label = t(THEME_TEXT[readTheme()]);
        fill(themeButton, icon(readTheme()));
        themeButton.setAttribute("aria-label", label);
        themeButton.title = label;
    };
    drawTheme();
    search = h("input", { type: "search", id: "search", placeholder: t("searchHint"), autocomplete: "off", spellcheck: "false", maxlength: 600, "aria-keyshortcuts": "/",
        input: () => setQuery(search.value.trim(), SEARCH_DELAY_MS),
        keydown: (event) => {
            if (event.key === "ArrowDown" && !event.isComposing) {
                event.preventDefault();
                browse?.focusFirst();
            }
        } });
    clear = h("button", { type: "button", class: "text-button search-clear", "aria-label": t("clearSearch"), hidden: true, click: () => {
            search.value = "";
            setQuery("", 0);
            search.focus();
        } }, icon("close"));
    menu = new Map(MENU.map(([name, href]) => [name, h("a", { href }, t(name))]));
    notice = h("div", { class: "lost", role: "alert", hidden: true });
    main = h("main", { id: "main", tabindex: -1 });
    fill(document.body, h("a", { class: "skip", href: "#main", click: (event) => {
            event.preventDefault();
            (main.querySelector("h1") ?? main).focus();
        } }, t("skip")), h("header", { class: "bar" }, h("a", { class: "wordmark", href: "#/" }, "useit"), h("form", { class: "search", role: "search", submit: (event) => {
            event.preventDefault();
            setQuery(search.value.trim(), 0);
        } }, h("label", { class: "hidden", for: "search" }, t("search")), icon("search"), search, clear, h("kbd", { "aria-hidden": "true" }, "/")), h("nav", { class: "menu", "aria-label": t("main") }, ...menu.values()), h("div", { class: "tools" }, langButton, themeButton)), notice, createIndexing(() => browse?.refresh()), main);
}
function showLost(error) {
    if ((error?.code ?? "") === lost)
        return;
    lost = error?.code ?? "";
    notice.hidden = !lost;
    const isToken = lost === "bad-token";
    if (lost)
        fill(notice, icon("warn"), h("div", {}, h("strong", {}, t(isToken ? "tokenTitle" : "offlineTitle")), h("p", {}, t(isToken ? "tokenText" : "offlineText"))), !isToken && h("button", { type: "button", class: "button", click: start }, t("retry")));
}
function show() {
    const before = route?.view;
    route = parseRoute(location.hash);
    if (route.view === "browse")
        lastList = browseHash(route);
    if (route.view !== before || !view) {
        view?.leave?.();
        browse = route.view === "browse" ? createBrowse(toSearch) : undefined;
        view = browse ?? (route.view === "download" ? createDownload() : createSettings());
        fill(main, view.element);
        scrollTo(0, 0);
        if (before && before !== route.view && route.view !== "browse")
            main.querySelector("h1")?.focus();
    }
    // While someone types, the field is ahead of the address.
    if (!typing && search.value.trim() !== route.q)
        search.value = route.q;
    clear.hidden = !search.value;
    browse?.update(route);
    for (const [name, link] of menu) {
        if (name === route.view)
            link.setAttribute("aria-current", "page");
        else
            link.removeAttribute("aria-current");
    }
    menu.get("browse").href = route.view === "browse" ? "#/" : lastList;
    const place = route.view;
    document.title = `${route.q || (route.view === "browse" ? "" : t(place)) || t("allItems")} · useit`;
}
function start() {
    view?.leave?.();
    view = undefined;
    setLang(readLang());
    document.documentElement.lang = currentLang();
    lost = "";
    buildShell();
    show();
}
addEventListener("hashchange", () => {
    if (takeToken())
        start();
    else
        show();
});
addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey)
        return;
    const isField = event.target instanceof Element && event.target.matches("input, select, textarea");
    if (event.key === "/" && !isField) {
        event.preventDefault();
        toSearch();
    }
    else if (event.key === "Escape") {
        if (event.target === search && search.value) {
            search.value = "";
            setQuery("", 0);
        }
        else if (!browse?.escape())
            return;
        event.preventDefault();
    }
});
onConnection(showLost);
applyTheme(readTheme());
takeToken();
start();
