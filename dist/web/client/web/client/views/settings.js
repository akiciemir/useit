import { call, isAbort, isLost } from "../api.js";
import { fill, h } from "../dom.js";
import { number, t } from "../texts/index.js";
import { errorBox, showError } from "./parts.js";
const MODES = [["enforce", "modeEnforce", "modeEnforceText"], ["suggest", "modeSuggest", "modeSuggestText"], ["off", "modeOff", "modeOffText"]];
const CHECKS = [["warn", "injectionWarn", "injectionWarnText"], ["off", "injectionOff", "injectionOffText"]];
const ORIGINS = ["bundled", "downloaded", "installed"];
export function createSettings() {
    const request = new AbortController();
    const { signal } = request;
    const body = h("div", {}, h("p", { class: "quiet" }, t("loading")));
    const element = h("section", { class: "page" }, h("h1", { tabindex: -1 }, t("settingsTitle")), body);
    const choice = (field, title, intro, options, config) => {
        const status = h("div", { class: "field-status", role: "status" });
        let saved = config[field];
        let last = Promise.resolve();
        let changes = 0;
        const inputs = options.map(([value]) => h("input", {
            type: "radio", name: field, value, id: `${field}-${value}`, "aria-describedby": `${field}-${value}-text`, checked: value === saved,
            change: () => {
                const change = ++changes;
                status.textContent = t("saving");
                last = last.then(async () => {
                    try {
                        saved = (await call("config", { method: "PUT", body: { [field]: value } }))[field];
                        if (change === changes)
                            status.textContent = t("saved");
                    }
                    catch (error) {
                        if (change !== changes)
                            return;
                        for (const input of inputs)
                            input.checked = input.value === saved;
                        fill(status, !isLost(error) && errorBox(error));
                    }
                });
            },
        }));
        return h("fieldset", { class: "choice", "aria-describedby": `${field}-intro` }, h("legend", {}, t(title)), h("p", { class: "quiet", id: `${field}-intro` }, t(intro)), ...options.map(([value, name, text], at) => h("div", { class: "option" }, inputs[at], h("label", { for: `${field}-${value}` }, h("strong", {}, t(name)), h("span", { id: `${field}-${value}-text` }, t(text))))), status);
    };
    const load = async () => {
        try {
            const [config, status] = await Promise.all([call("config", { signal }), call("status", { signal })]);
            fill(body, choice("mode", "modeTitle", "modeIntro", MODES, config), choice("injection", "injectionTitle", "injectionIntro", CHECKS, config), h("h2", {}, t("aboutTitle")), h("dl", { class: "facts" }, ...[["entries", number(status.total)], ...ORIGINS.map((origin) => [origin, number(status.byOrigin[origin] ?? 0)]),
                ["home", status.home], ["version", status.version]].map(([key, value]) => h("div", {}, h("dt", {}, t(key)), h("dd", {}, value)))));
        }
        catch (error) {
            if (!isAbort(error))
                showError(body, error, () => void load());
        }
    };
    void load();
    return { element, leave: () => request.abort() };
}
