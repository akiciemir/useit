import { h, icon } from "../dom.js";
import { browseHash } from "../route.js";
import { currentLang, number, t } from "../texts/index.js";
/** Names of groups and topics by id, in the current language. */
export function topicNames(groups) {
    const lang = currentLang();
    return new Map(groups.flatMap((group) => [[group.id, group[lang]], ...group.topics.map((topic) => [topic.id, topic[lang]])]));
}
/** Splits a text at the words of the search, so that the hits can be marked. */
export function splitHits(text, query) {
    const words = query.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
    if (words.length === 0)
        return [{ text, hit: false }];
    return text.split(new RegExp(`(${words.sort((a, b) => b.length - a.length).join("|")})`, "giu"))
        .map((part, at) => ({ text: part, hit: at % 2 === 1 })).filter((part) => part.text);
}
const marked = (text, query) => splitHits(text, query).map((part) => (part.hit ? h("mark", {}, part.text) : part.text));
/** Third-party text is English as a rule; what the user installed can be in any language. */
export const textLang = (row) => (row.origin === "installed" ? undefined : "en");
export function rowElement(row, at, filters, names) {
    const topic = names.get(row.topics[0] ?? "") ?? "";
    const more = row.topics.length > 1 ? ` ${t("moreTopics", { n: String(row.topics.length - 1) })}` : "";
    return h("li", { class: "row", "data-id": row.id }, h("div", { class: "row-main" }, h("a", { class: "row-name", href: browseHash(filters, row.id), "aria-describedby": `about-${at}` }, ...marked(row.name, filters.q)), h("p", { class: "row-about", id: `about-${at}`, lang: textLang(row) }, ...marked(row.description || t("noDescription"), filters.q))), h("div", { class: "row-topic" }, h("span", {}, topic + more), h("span", { class: "quiet" }, `${t(row.kind)}, ${t(row.origin).toLocaleLowerCase(currentLang())}`)), h("div", { class: "row-source" }, h("span", {}, row.repo || t("localSource")), h("span", { class: "quiet" }, row.license || t("noLicense"))), h("div", { class: "row-risk" }, row.installs > 0 && h("span", {}, t("installs", { n: number(row.installs) })), row.risk === "warn" ? h("span", { class: "risk-warn" }, icon("warn"), t("warnShort")) : h("span", { class: "quiet" }, t("safe"))));
}
export function skeletonRows() {
    return Array.from({ length: 12 }, () => h("li", { class: "row row-empty", "aria-hidden": "true" }, h("div", { class: "row-main" }, h("span", { class: "bone" }), h("span", { class: "bone bone-long" }))));
}
