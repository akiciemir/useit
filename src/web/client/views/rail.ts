import { h, icon } from "../dom.ts";
import { browseHash, type Filters } from "../route.ts";
import { currentLang, number, t } from "../texts/index.ts";
import type { Group } from "../types.ts";
import { moveWithArrows } from "./parts.ts";

export interface Rail {
  element: HTMLElement;
  setGroups: (groups: Group[]) => void;
  update: (filters: Filters) => void;
}

/** All links are built once and only updated, so that the focus stays where it is. */
export function createRail(close: () => void): Rail {
  const list = h("ul", { class: "rail-list" });
  const element = h("nav", { class: "rail", id: "topics", "aria-label": t("topics"), keydown: (event: KeyboardEvent) => moveWithArrows(list, event, "a") },
    h("button", { type: "button", class: "text-button rail-close", click: close }, icon("back"), t("backToList")), list);
  const links: { link: HTMLAnchorElement; category: string }[] = [];
  const topicLists: { list: HTMLElement; group: string }[] = [];
  let filters: Filters | undefined;

  const entry = (category: string, name: string, count: number | undefined, className = ""): HTMLAnchorElement => {
    const link = h("a", { class: className }, h("span", {}, name), count !== undefined && h("span", { class: "count" }, number(count)));
    links.push({ link, category });
    return link;
  };

  const update = (next: Filters): void => {
    filters = next;
    const group = next.category.split("/", 1)[0];
    for (const { link, category } of links) {
      link.setAttribute("href", browseHash({ ...next, category, page: 1 }));
      if (category === next.category) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    for (const topics of topicLists) topics.list.hidden = topics.group !== group;
  };

  const setGroups = (groups: Group[]): void => {
    const lang = currentLang();
    links.length = 0;
    topicLists.length = 0;
    list.replaceChildren(h("li", {}, entry("", t("all"), undefined)), ...groups.map((group) => {
      const topics = h("ul", { "aria-label": group[lang] }, ...group.topics.map((topic) => h("li", {}, entry(topic.id, topic[lang], topic.count))));
      topicLists.push({ list: topics, group: group.id });
      return h("li", {}, entry(group.id, group[lang], group.count, "group"), topics);
    }));
    if (filters) update(filters);
  };

  return { element, setGroups, update };
}
