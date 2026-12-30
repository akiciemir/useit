import { call } from "../api.ts";
import { h, icon } from "../dom.ts";
import { browseHash, type Filters, type Route } from "../route.ts";
import { t } from "../texts/index.ts";
import type { Group } from "../types.ts";
import { keepFocus, type View } from "./parts.ts";
import { createRail } from "./rail.ts";
import { createReader } from "./reader.ts";
import { createResults } from "./results.ts";

export interface Browse extends View {
  update: (route: Route) => void;
  focusFirst: () => void;
  /** Asks again for the topics and the list. */
  refresh: () => void;
  /** False when there was nothing to close. */
  escape: () => boolean;
}

export function createBrowse(toSearch: () => void): Browse {
  let route: Route | undefined;
  let groups: Group[] = [];
  let scrolled = 0;

  // On narrow screens the topics take the place of the list while they are open.
  const isChoosing = (): boolean => element.classList.contains("is-choosing");
  const openTopics = (): void => {
    element.classList.add("is-choosing");
    rail.element.querySelector<HTMLElement>("[aria-current]")?.focus();
  };
  const closeTopics = (): void => {
    element.classList.remove("is-choosing");
    topicsButton.focus();
  };
  const rail = createRail(closeTopics);
  rail.element.addEventListener("click", (event) => {
    if (!isChoosing() || !(event.target as Element).closest("a")) return;
    element.classList.remove("is-choosing");
    results.focusHeading();
  });
  const topicsButton = h("button", { type: "button", class: "button topics-button", click: openTopics }, icon("list"), t("topics"));
  const go = (filters: Filters): void => {
    location.hash = browseHash(filters);
  };
  const close = (): void => {
    const id = route!.id;
    location.hash = browseHash(route!);
    // The list is hidden behind the reader on narrow screens until the new address is handled.
    addEventListener("hashchange", () => results.focusRow(id), { once: true });
  };

  const results = createResults(go, toSearch, topicsButton);
  const reader = createReader(close);
  const element = h("div", { class: "browse" }, rail.element, results.element, reader.element);

  const loadGroups = async (): Promise<void> => {
    try {
      ({ groups } = await call<{ groups: Group[] }>("categories"));
      keepFocus(rail.element, () => rail.setGroups(groups));
      results.setGroups(groups);
      reader.setGroups(groups);
    } catch {
      // The list reports the same trouble, and it works without the names of the topics.
    }
  };
  void loadGroups();

  return {
    element,
    update(next) {
      const before = route;
      route = next;
      if (next.id && !before?.id) scrolled = scrollY;
      element.classList.toggle("is-reading", Boolean(next.id));
      rail.update(next);
      results.update(next, next.id);
      reader.show(next.id, before !== undefined && before.id !== next.id);
      if (before?.id && !next.id) scrollTo(0, scrolled);
    },
    focusFirst: results.focusFirst,
    refresh() {
      void loadGroups();
      results.refresh();
    },
    escape() {
      if (reader.escape()) return true;
      if (isChoosing()) {
        closeTopics();
        return true;
      }
      if (!route?.id) return false;
      close();
      return true;
    },
    leave() {
      results.leave();
      reader.leave();
    },
  };
}
