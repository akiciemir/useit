import { call, isLost } from "../api.ts";
import { h } from "../dom.ts";
import { t } from "../texts/index.ts";
import type { Status } from "../types.ts";

/** Says that the catalog is being built, and calls done once it is ready. */
export function createIndexing(done: () => void): HTMLElement {
  const element = h("p", { class: "indexing", role: "status" });
  let waited = false;
  // A new shell, after a language switch, has its own notice.
  const later = (ms: number): void => void setTimeout(() => element.isConnected && void ask(), ms);
  const ask = async (): Promise<void> => {
    try {
      const { indexing } = await call<Status>("status");
      if (indexing) {
        waited = true;
        if (!element.textContent) element.textContent = t("indexing");
        later(1000);
      } else {
        element.textContent = "";
        if (waited) done();
      }
    } catch (error) {
      if (isLost(error)) later(3000);
    }
  };
  void ask();
  return element;
}
