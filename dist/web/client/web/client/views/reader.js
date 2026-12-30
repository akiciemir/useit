import { call, isAbort } from "../api.js";
import { fill, h, icon } from "../dom.js";
import { browseHash, NO_FILTERS } from "../route.js";
import { bytes, currentLang, number, t } from "../texts/index.js";
import { createEnable, warningList } from "./enable.js";
import { renderText, webAddress } from "./markdown.js";
import { showError } from "./parts.js";
import { textLang, topicNames } from "./rows.js";
export function createReader(close) {
    let current = "";
    let detail;
    let groups = [];
    let request;
    let enable;
    const topics = h("dd");
    const body = h("div", { class: "reader-body" });
    const element = h("article", { class: "reader", hidden: true, "aria-labelledby": "reader-title" }, h("div", { class: "reader-bar" }, h("button", { type: "button", class: "text-button", click: close }, icon("back"), t("backToList"))), body);
    const drawTopics = () => {
        const names = topicNames(groups);
        fill(topics, ...(detail?.item.topics ?? []).map((id) => h("a", { href: browseHash({ ...NO_FILTERS, category: id }) }, names.get(id) ?? id)));
    };
    const fact = (key, value) => h("div", {}, h("dt", {}, t(key)), typeof value === "string" ? h("dd", {}, value) : value);
    const draw = (shown) => {
        const { item, text, files, source, warnings, changed } = shown;
        const url = webAddress(source);
        const size = bytes(files.reduce((sum, file) => sum + file.bytes, 0));
        const shownText = renderText(text);
        enable = createEnable(shown);
        drawTopics();
        fill(body, h("h2", { tabindex: -1, id: "reader-title" }, item.name), Boolean(item.description) && h("p", { class: "lead", lang: textLang(item) }, item.description), h("dl", { class: "facts" }, fact("source", url ? h("dd", {}, h("a", { href: url.href, target: "_blank", rel: "noopener noreferrer" }, item.repo, icon("link")), h("span", { class: "address" }, ` ${url.host}`)) : item.repo || t("localSource")), fact("license", item.license || t("noLicense")), fact("type", `${t(item.kind)}, ${t(item.origin).toLocaleLowerCase(currentLang())}`), item.topics.length > 0 && h("div", {}, h("dt", {}, t("topics")), topics), item.installs > 0 && fact("popularity", number(item.installs))), changed && h("div", { class: "note note-warn" }, icon("warn"), h("p", {}, t("changed"))), warnings.length > 0 && h("div", { class: "note note-warn" }, icon("warn"), h("div", {}, h("h3", {}, t("warningsTitle")), warningList(warnings))), enable.element, h("details", { class: "files" }, h("summary", {}, t("files"), h("span", { class: "quiet" }, files.length === 1 ? t("oneFile", { size }) : t("filesCount", { n: number(files.length), size }))), h("ul", {}, ...files.map((file) => h("li", {}, h("span", {}, file.path), h("span", { class: "quiet" }, bytes(file.bytes)))))), h("div", { class: "prose", lang: textLang(item) }, shownText.length > 0 ? shownText : h("p", {}, t("noText"))));
    };
    const load = async (focus) => {
        request?.abort();
        const { signal } = (request = new AbortController());
        enable = undefined;
        element.setAttribute("aria-busy", "true");
        fill(body, h("p", { class: "quiet", role: "status", tabindex: -1 }, t("loading")));
        if (focus)
            body.querySelector("p").focus();
        try {
            detail = await call(`item?id=${encodeURIComponent(current)}`, { signal });
            const waiting = body.contains(document.activeElement);
            draw(detail);
            element.scrollTo(0, 0);
            if (focus && waiting)
                body.querySelector("h2").focus({ preventScroll: true });
        }
        catch (error) {
            if (isAbort(error))
                return;
            showError(body, error, () => void load(true));
        }
        element.removeAttribute("aria-busy");
    };
    return {
        element,
        setGroups(value) {
            groups = value;
            drawTopics();
        },
        show(id, focus) {
            if (id === current)
                return;
            current = id;
            detail = undefined;
            element.hidden = !id;
            if (id)
                void load(focus);
            else {
                request?.abort();
                element.removeAttribute("aria-busy");
            }
        },
        escape: () => enable?.escape() ?? false,
        leave: () => request?.abort(),
    };
}
