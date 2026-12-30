import { h, icon } from "../dom.js";
import { bytes, number, t } from "../texts/index.js";
import { skipName, translate } from "../texts/messages.js";
const facts = (rows) => h("dl", { class: "facts" }, ...rows.map(([key, value]) => h("div", {}, h("dt", {}, t(key)), h("dd", {}, value))));
export function planElement(plan, target, start) {
    const missing = Math.max(0, target - plan.installed);
    const title = h("h2", { tabindex: -1 }, t("planTitle"));
    const button = h("button", { type: "button", class: "button button-main", click: () => start(button) }, t("start"));
    const box = h("div", {}, title, facts([
        ["planMissing", t("planMissingValue", { n: number(missing) })],
        ["planSize", bytes(plan.estimatedBytes)],
        ["planDestination", plan.destination],
        ["planInstalled", number(plan.installed)],
        ["planListed", t("planListedValue", { n: number(plan.listed), repos: number(plan.repos) })],
    ]), missing > 0 ? button : h("p", { class: "note" }, t("planReached")));
    return [box, title];
}
const reasons = (key, total, rows) => h("details", { class: "files" }, h("summary", {}, t(key), h("span", { class: "quiet" }, number(total))), h("ul", {}, ...rows.map(([name, value]) => h("li", {}, h("span", {}, name), h("span", { class: "quiet" }, value)))));
export function resultElement(state, stopped) {
    const skipped = Object.entries(state.skipped);
    const failed = Object.entries(state.failed);
    const reason = state.state === "failed" || state.state === "done" ? translate(state.message) : "";
    const lang = reason === state.message ? "en" : undefined;
    return h("div", { class: "result" }, facts([["resultAdded", number(state.added)], ["resultTotal", number(state.installed)], ["resultRepos", number(state.reposDone)]]), stopped && h("p", {}, t("stoppedHint")), Boolean(reason) && (state.state === "failed" ? h("div", { class: "note note-warn" }, icon("warn"), h("p", { lang }, reason)) : h("p", {}, t("endedEarly", { reason }))), skipped.length > 0 && reasons("resultSkipped", skipped.reduce((sum, [, count]) => sum + count, 0), skipped.map(([name, count]) => [skipName(name), number(count)])), failed.length > 0 && reasons("resultFailed", failed.length, failed.map(([repo, why]) => [repo, translate(why)])));
}
