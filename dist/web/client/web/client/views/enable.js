import { ApiError, call, isLost } from "../api.js";
import { fill, h, icon } from "../dom.js";
import { t } from "../texts/index.js";
import { translate } from "../texts/messages.js";
import { errorBox } from "./parts.js";
export const warningList = (warnings) => h("ul", { class: "warnings" }, ...warnings.map((text) => {
    const shown = translate(text);
    return h("li", { lang: shown === text ? "en" : undefined }, shown);
}));
/** The button, the question for entries with warnings, and what came of it. */
export function createEnable({ item, warnings, enabled }) {
    const element = h("div", { class: "enable" });
    const status = h("p", { class: "enable-status", role: "status" });
    const place = h("div");
    let asking = false;
    const button = h("button", { type: "button", class: "button button-main", click: () => (item.risk === "warn" || warnings.length > 0 ? ask(warnings) : void send(false)) }, t("enable"));
    const done = (key, target) => {
        fill(element, status);
        fill(status, icon("check"), t(key, { target }));
    };
    const idle = (focus) => {
        asking = false;
        fill(place, button);
        status.textContent = t("enableTo", { target: enabled.target });
        if (focus)
            button.focus();
    };
    const ask = (reasons) => {
        asking = true;
        const title = h("h3", { id: "confirm-title", tabindex: -1 }, t("confirmTitle"));
        status.textContent = "";
        fill(place, h("div", { class: "note note-warn confirm", role: "group", "aria-labelledby": "confirm-title" }, icon("warn"), h("div", {}, title, h("p", {}, t("confirmText")), reasons.join() !== warnings.join() && warningList(reasons), h("div", { class: "actions" }, h("button", { type: "button", class: "button button-warn", click: () => void send(true) }, t("confirmYes")), h("button", { type: "button", class: "button", click: () => idle(true) }, t("cancel"))))));
        title.focus();
    };
    const send = async (confirm) => {
        const buttons = place.querySelectorAll("button");
        for (const each of buttons)
            each.disabled = true;
        status.textContent = t("enabling");
        try {
            const { target } = await call("enable", { method: "POST", body: { id: item.id, confirm } });
            done("enabledAt", target);
            status.setAttribute("tabindex", "-1");
            status.focus();
        }
        catch (error) {
            for (const each of buttons)
                each.disabled = false;
            if (error instanceof ApiError && error.code === "needs-confirmation")
                return ask(error.warnings);
            idle(true);
            if (!isLost(error))
                place.append(errorBox(error));
        }
    };
    if (enabled.exists)
        done("existsAt", enabled.target);
    else {
        fill(element, place, status);
        idle(false);
    }
    return {
        element,
        escape() {
            if (asking)
                idle(true);
            else
                return false;
            return true;
        },
    };
}
