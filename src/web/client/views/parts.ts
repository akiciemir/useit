import { ApiError, isLost } from "../api.ts";
import { fill, h, icon } from "../dom.ts";
import { errorText, t } from "../texts/index.ts";

export interface View {
  element: HTMLElement;
  leave?: () => void;
}

/** The notice at the top of the page covers a lost server, so the place of the request stays empty. */
export function showError(place: Element, error: unknown, retry?: () => void): void {
  if (isLost(error)) return fill(place);
  if (!(error instanceof ApiError)) console.error(error);
  fill(place, errorBox(error, retry));
}

export function errorBox(error: unknown, retry?: () => void): HTMLElement {
  return h("div", { class: "note note-warn", role: "alert" }, icon("warn"),
    h("div", {}, h("strong", {}, t("errorTitle")), h("p", {}, errorText(error instanceof ApiError ? error.code : "")),
      retry && h("button", { type: "button", class: "button", click: retry }, t("retry"))));
}

/** Redraws without taking the focus from a link that comes back, and without scrolling to it. */
export function keepFocus(box: Element, redraw: () => void): void {
  const focused = document.activeElement;
  const href = focused && box.contains(focused) ? focused.getAttribute("href") : null;
  redraw();
  if (href) [...box.querySelectorAll("a")].find((link) => link.getAttribute("href") === href)?.focus({ preventScroll: true });
}

/** Up, Down, Home and End move between the links of a list. */
export function moveWithArrows(list: HTMLElement, event: KeyboardEvent, selector: string, before?: () => void): void {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const links = [...list.querySelectorAll<HTMLElement>(selector)].filter((link) => !link.closest("[hidden]"));
  const at = links.findIndex((link) => link === document.activeElement);
  if (at < 0) return;
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  if (to < 0) before?.();
  else links[Math.min(to, links.length - 1)]!.focus();
}
