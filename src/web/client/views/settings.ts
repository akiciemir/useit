import { call, isAbort, isLost } from "../api.ts";
import { fill, h } from "../dom.ts";
import { number, t, type Key } from "../texts/index.ts";
import type { Config, Origin, Status } from "../types.ts";
import { errorBox, showError, type View } from "./parts.ts";

type Option = [value: string, name: Key, text: Key];

const MODES: Option[] = [["enforce", "modeEnforce", "modeEnforceText"], ["suggest", "modeSuggest", "modeSuggestText"], ["off", "modeOff", "modeOffText"]];
const CHECKS: Option[] = [["warn", "injectionWarn", "injectionWarnText"], ["off", "injectionOff", "injectionOffText"]];
const ORIGINS: Origin[] = ["bundled", "downloaded", "installed"];

export function createSettings(): View {
  const request = new AbortController();
  const { signal } = request;
  const body = h("div", {}, h("p", { class: "quiet" }, t("loading")));
  const element = h("section", { class: "page" }, h("h1", { tabindex: -1 }, t("settingsTitle")), body);

  const choice = (field: keyof Config, title: Key, intro: Key, options: Option[], config: Config): HTMLElement => {
    const status = h("div", { class: "field-status", role: "status" });
    let saved: string = config[field];
    let last = Promise.resolve();
    let changes = 0;
    const inputs = options.map(([value]) => h("input", {
      type: "radio", name: field, value, id: `${field}-${value}`, "aria-describedby": `${field}-${value}-text`, checked: value === saved,
      change: () => {
        const change = ++changes;
        status.textContent = t("saving");
        last = last.then(async () => {
          try {
            saved = (await call<Config>("config", { method: "PUT", body: { [field]: value } }))[field];
            if (change === changes) status.textContent = t("saved");
          } catch (error) {
            if (change !== changes) return;
            for (const input of inputs) input.checked = input.value === saved;
            fill(status, !isLost(error) && errorBox(error));
          }
        });
      },
    }));
    return h("fieldset", { class: "choice", "aria-describedby": `${field}-intro` }, h("legend", {}, t(title)), h("p", { class: "quiet", id: `${field}-intro` }, t(intro)),
      ...options.map(([value, name, text], at) => h("div", { class: "option" }, inputs[at],
        h("label", { for: `${field}-${value}` }, h("strong", {}, t(name)), h("span", { id: `${field}-${value}-text` }, t(text))))),
      status);
  };

  const load = async (): Promise<void> => {
    try {
      const [config, status] = await Promise.all([call<Config>("config", { signal }), call<Status>("status", { signal })]);
      fill(body,
        choice("mode", "modeTitle", "modeIntro", MODES, config),
        choice("injection", "injectionTitle", "injectionIntro", CHECKS, config),
        h("h2", {}, t("aboutTitle")),
        h("dl", { class: "facts" }, ...([["entries", number(status.total)], ...ORIGINS.map((origin) => [origin, number(status.byOrigin[origin] ?? 0)]),
          ["home", status.home], ["version", status.version]] as [Key, string][]).map(([key, value]) => h("div", {}, h("dt", {}, t(key)), h("dd", {}, value)))));
    } catch (error) {
      if (!isAbort(error)) showError(body, error, () => void load());
    }
  };
  void load();
  return { element, leave: () => request.abort() };
}
