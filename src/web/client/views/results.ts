import { call, isAbort } from "../api.ts";
import { fill, h, icon } from "../dom.ts";
import { browseHash, filterQuery, NO_FILTERS, type Filters } from "../route.ts";
import { currentLang, number, t, type Key } from "../texts/index.ts";
import type { Group, Page } from "../types.ts";
import { keepFocus, moveWithArrows, showError } from "./parts.ts";
import { rowElement, skeletonRows, topicNames } from "./rows.ts";

export interface Results {
  element: HTMLElement;
  setGroups: (groups: Group[]) => void;
  update: (filters: Filters, openId: string) => void;
  focusFirst: () => void;
  focusRow: (id: string) => void;
  focusHeading: () => void;
  refresh: () => void;
  leave: () => void;
}

const FILTERS: { name: "kind" | "origin" | "risk"; label: Key; values: Key[] }[] = [
  { name: "kind", label: "type", values: ["skill", "agent"] },
  { name: "origin", label: "origin", values: ["installed", "bundled", "downloaded"] },
  { name: "risk", label: "risk", values: ["safe", "warn"] },
];

export function createResults(go: (filters: Filters) => void, toSearch: () => void, topicsButton: HTMLElement): Results {
  let filters: Filters = NO_FILTERS;
  let openId = "";
  let shown: string | undefined;
  let page: Page | undefined;
  let groups: Group[] = [];
  let request: AbortController | undefined;

  const heading = h("h1", { tabindex: -1 });
  const covers = h("p", { class: "covers", hidden: true });
  const count = h("p", { class: "result-count", role: "status" });
  const selects = FILTERS.map(({ name, label, values }) => {
    const select = h("select", { change: () => go({ ...filters, [name]: select.value, page: 1 }) },
      h("option", { value: "" }, t("any")), ...values.map((value) => h("option", { value }, t(value))));
    return { name, select, field: h("label", { class: "filter" }, h("span", {}, t(label)), select) };
  });
  const clear = h("button", { type: "button", class: "text-button", hidden: true, click: () => go({ ...filters, kind: "", origin: "", risk: "", page: 1 }) }, t("clearFilters"));
  const list = h("ul", { class: "rows", "aria-label": t("list"), keydown: (event: KeyboardEvent) => moveWithArrows(list, event, ".row-name", toSearch) });
  const state = h("div", { class: "state" });
  const pager = h("nav", { class: "pager", "aria-label": t("pages"), hidden: true });
  const element = h("section", { class: "results" },
    h("div", { class: "results-head" }, h("div", { class: "results-title" }, heading, count), covers,
      h("div", { class: "filters" }, topicsButton, ...selects.map(({ field }) => field), clear)),
    list, state, pager);

  const drawHead = (): void => {
    const [group, topic] = [groups.find(({ id }) => id === filters.category.split("/", 1)[0]), filters.category];
    const chosen = group?.topics.find(({ id }) => id === topic) ?? group;
    const name = chosen?.[currentLang()] ?? "";
    heading.textContent = filters.q ? t("resultsFor", { q: filters.q }) : name || t("allItems");
    // The catalog describes its topics in English only.
    const about = filters.q ? (name ? t("inTopic", { name }) : "") : chosen && "covers" in chosen && currentLang() === "en" ? chosen.covers : "";
    covers.textContent = about;
    covers.hidden = !about;
    for (const { name: filter, select } of selects) select.value = filters[filter];
    clear.hidden = !(filters.kind || filters.origin || filters.risk);
  };

  const markOpen = (): void => {
    for (const row of list.querySelectorAll<HTMLElement>(".row")) {
      const link = row.querySelector(".row-name");
      if (row.dataset["id"] === openId && openId) link?.setAttribute("aria-current", "true");
      else link?.removeAttribute("aria-current");
    }
  };

  const drawEmpty = (): void => {
    const filtered = filters.kind || filters.origin || filters.risk || filters.category;
    fill(state, h("div", { class: "empty" }, h("h2", {}, t("emptyTitle")),
      h("p", {}, t(filters.q ? "emptySearch" : filtered ? "emptyFilters" : "emptyCatalog")),
      Boolean(filtered) && h("a", { class: "button", href: browseHash({ ...NO_FILTERS, q: filters.q }) }, t("clearFilters"))));
  };

  const drawPage = (): void => {
    if (!page) return;
    const { total, pageSize, items } = page;
    const names = topicNames(groups);
    fill(list, ...items.map((row, at) => rowElement(row, at, filters, names)));
    fill(state);
    count.textContent = filters.q && total >= 100 ? t("best", { n: number(total) }) : total === 1 ? t("one") : t("many", { n: number(total) });
    if (items.length === 0) drawEmpty();
    const last = Math.ceil(total / pageSize);
    const step = (to: number, key: Key, name: "back" | "open"): HTMLElement =>
      to >= 1 && to <= last ? h("a", { class: "button", href: browseHash({ ...filters, page: to }), rel: key === "next" ? "next" : "prev" }, icon(name), t(key))
        : h("span", { class: "button", "aria-disabled": "true" }, icon(name), t(key));
    pager.hidden = last < 2;
    const from = (filters.page - 1) * pageSize + 1;
    fill(pager, step(filters.page - 1, "previous", "back"),
      h("span", {}, t("range", { from: number(from), to: number(Math.min(total, from + pageSize - 1)), total: number(total) })),
      step(filters.page + 1, "next", "open"));
    markOpen();
  };

  const load = async (keepScroll = false): Promise<void> => {
    request?.abort();
    const { signal } = (request = new AbortController());
    shown = filterQuery(filters);
    list.setAttribute("aria-busy", "true");
    if (!page) {
      fill(list, ...skeletonRows());
      count.textContent = t("loading");
    }
    try {
      page = await call<Page>(`items?${shown || "page=1"}`, { signal });
      keepFocus(element, drawPage);
      if (!keepScroll) element.scrollTo(0, 0);
    } catch (error) {
      if (isAbort(error)) return;
      page = undefined;
      fill(list);
      count.textContent = "";
      pager.hidden = true;
      showError(state, error, () => void load());
    }
    list.removeAttribute("aria-busy");
  };

  return {
    element,
    setGroups(value) {
      groups = value;
      drawHead();
      keepFocus(element, drawPage);
    },
    update(next, id) {
      filters = next;
      openId = id;
      drawHead();
      if (filterQuery(next) !== shown) void load();
      else markOpen();
    },
    focusFirst: () => list.querySelector<HTMLElement>(".row-name")?.focus(),
    focusRow(id) {
      const row = [...list.querySelectorAll<HTMLElement>(".row")].find((each) => each.dataset["id"] === id);
      (row?.querySelector<HTMLElement>(".row-name") ?? heading).focus();
    },
    focusHeading: () => heading.focus(),
    refresh: () => void load(true),
    leave: () => request?.abort(),
  };
}
