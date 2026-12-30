import { call } from "../api.js";
import { h, icon } from "../dom.js";
import { browseHash } from "../route.js";
import { t } from "../texts/index.js";
import { keepFocus } from "./parts.js";
import { createRail } from "./rail.js";
import { createReader } from "./reader.js";
import { createResults } from "./results.js";
export function createBrowse(toSearch) {
    let route;
    let groups = [];
    let scrolled = 0;
    // On narrow screens the topics take the place of the list while they are open.
    const isChoosing = () => element.classList.contains("is-choosing");
    const openTopics = () => {
        element.classList.add("is-choosing");
        rail.element.querySelector("[aria-current]")?.focus();
    };
    const closeTopics = () => {
        element.classList.remove("is-choosing");
        topicsButton.focus();
    };
    const rail = createRail(closeTopics);
    rail.element.addEventListener("click", (event) => {
        if (!isChoosing() || !event.target.closest("a"))
            return;
        element.classList.remove("is-choosing");
        results.focusHeading();
    });
    const topicsButton = h("button", { type: "button", class: "button topics-button", click: openTopics }, icon("list"), t("topics"));
    const go = (filters) => {
        location.hash = browseHash(filters);
    };
    const close = () => {
        const id = route.id;
        location.hash = browseHash(route);
        // The list is hidden behind the reader on narrow screens until the new address is handled.
        addEventListener("hashchange", () => results.focusRow(id), { once: true });
    };
    const results = createResults(go, toSearch, topicsButton);
    const reader = createReader(close);
    const element = h("div", { class: "browse" }, rail.element, results.element, reader.element);
    const loadGroups = async () => {
        try {
            ({ groups } = await call("categories"));
            keepFocus(rail.element, () => rail.setGroups(groups));
            results.setGroups(groups);
            reader.setGroups(groups);
        }
        catch {
            // The list reports the same trouble, and it works without the names of the topics.
        }
    };
    void loadGroups();
    return {
        element,
        update(next) {
            const before = route;
            route = next;
            if (next.id && !before?.id)
                scrolled = scrollY;
            element.classList.toggle("is-reading", Boolean(next.id));
            rail.update(next);
            results.update(next, next.id);
            reader.show(next.id, before !== undefined && before.id !== next.id);
            if (before?.id && !next.id)
                scrollTo(0, scrolled);
        },
        focusFirst: results.focusFirst,
        refresh() {
            void loadGroups();
            results.refresh();
        },
        escape() {
            if (reader.escape())
                return true;
            if (isChoosing()) {
                closeTopics();
                return true;
            }
            if (!route?.id)
                return false;
            close();
            return true;
        },
        leave() {
            results.leave();
            reader.leave();
        },
    };
}
