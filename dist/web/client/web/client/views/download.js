import { ApiError, call, isAbort, isLost } from "../api.js";
import { fill, h } from "../dom.js";
import { number, t } from "../texts/index.js";
import { translate } from "../texts/messages.js";
import { errorBox, showError } from "./parts.js";
import { planElement, resultElement } from "./download_parts.js";
const MAX_TARGET = 1_000_000;
const POLL_MS = 1000;
export function createDownload() {
    const request = new AbortController();
    const { signal } = request;
    let planning;
    let timer;
    const input = h("input", { id: "target", type: "number", inputmode: "numeric", min: 1, max: MAX_TARGET, step: 1, value: 10000, required: true, "aria-describedby": "target-hint target-wrong" });
    const wrong = h("p", { class: "field-error", id: "target-wrong", role: "alert" });
    const planButton = h("button", { type: "submit", class: "button" }, t("showPlan"));
    const form = h("form", { class: "target", novalidate: true, submit: (event) => void showPlan(event) }, h("label", { for: "target" }, t("target")), h("div", { class: "target-line" }, input, planButton), h("p", { class: "quiet", id: "target-hint" }, t("targetHint")), wrong);
    const plan = h("div", { class: "plan" });
    const news = h("p", { class: "download-news", role: "status" });
    const work = h("div", { class: "work" });
    const element = h("section", { class: "page" }, h("h1", { tabindex: -1 }, t("downloadTitle")), h("p", { class: "lead" }, t("downloadIntro")), news, work, form, plan);
    const bar = h("progress", { "aria-label": t("running") });
    const amount = h("strong");
    const detail = h("span", { class: "quiet" });
    const repo = h("p", { class: "quiet last-repo" });
    const stopButton = h("button", { type: "button", class: "button", click: () => void stop() }, t("stop"));
    const running = h("div", { class: "running" }, h("div", { class: "running-line" }, amount, detail), bar, repo, h("div", { class: "actions" }, stopButton, h("span", { class: "quiet" }, t("stopHint"))));
    const say = (text) => {
        if (news.textContent !== text)
            news.textContent = text;
    };
    const draw = (state) => {
        const active = state.state === "running" || state.state === "stopping";
        form.hidden = active;
        plan.hidden = active;
        if (active) {
            if (!running.isConnected)
                fill(work, running);
            say(t(state.state === "running" ? "running" : "stopping"));
            bar.max = Math.max(state.target, 1);
            bar.value = Math.min(state.installed, state.target);
            amount.textContent = t("progress", { installed: number(state.installed), target: number(state.target) });
            detail.textContent = t("progressDetail", { added: number(state.added), repos: number(state.reposDone) });
            repo.textContent = state.current && t("lastRepo", { name: translate(state.current) });
            stopButton.disabled = state.state === "stopping";
            return;
        }
        const stopped = state.state === "idle" && state.message === "stopped";
        if (state.state === "idle" && !stopped)
            return fill(work);
        if (!plan.hasChildNodes())
            input.value = String(state.target);
        say(t(stopped ? "stopped" : state.state === "failed" ? "failed" : "done"));
        fill(work, resultElement(state, stopped));
    };
    const follow = async () => {
        try {
            const state = await call("download", { signal });
            draw(state);
            if (state.state === "running" || state.state === "stopping")
                timer = setTimeout(() => void follow(), POLL_MS);
            else if (state.state === "idle" && !state.message) {
                const { downloadRunning } = await call("status", { signal });
                say(downloadRunning ? t("elsewhere") : "");
            }
        }
        catch (error) {
            if (isAbort(error))
                return;
            // The page keeps asking, so that it recovers on its own when only one answer was lost.
            if (isLost(error))
                timer = setTimeout(() => void follow(), POLL_MS * 3);
            else
                showError(work, error, () => void follow());
        }
    };
    const stop = async () => {
        stopButton.disabled = true;
        say(t("stopping"));
        try {
            await call("download/stop", { method: "POST" });
        }
        catch (error) {
            stopButton.disabled = false;
            if (!isLost(error))
                running.append(errorBox(error));
        }
    };
    const start = async (target, button) => {
        button.disabled = true;
        try {
            await call("download", { method: "POST", body: { target } });
            fill(plan);
            clearTimeout(timer);
            await follow();
            stopButton.focus();
        }
        catch (error) {
            button.disabled = false;
            if (error instanceof ApiError && error.code === "running")
                say(t("elsewhere"));
            else if (!isLost(error))
                plan.append(errorBox(error));
        }
    };
    const showPlan = async (event) => {
        event.preventDefault();
        const target = Number(input.value);
        const isValid = Number.isInteger(target) && target >= 1 && target <= MAX_TARGET;
        wrong.textContent = isValid ? "" : t("targetWrong");
        input.setAttribute("aria-invalid", String(!isValid));
        if (!isValid)
            return input.focus();
        planning?.abort();
        planning = new AbortController();
        const { signal: planSignal } = planning;
        fill(plan, h("p", { class: "quiet", role: "status" }, t("planning")));
        try {
            const answer = await call(`download/plan?target=${target}`, { signal: planSignal });
            const [box, title] = planElement(answer, target, (button) => void start(target, button));
            fill(plan, box);
            title.focus();
        }
        catch (error) {
            if (!isAbort(error))
                showError(plan, error, () => form.requestSubmit());
        }
    };
    input.addEventListener("input", () => {
        planning?.abort();
        fill(plan);
    });
    void follow();
    return {
        element,
        leave() {
            clearTimeout(timer);
            request.abort();
            planning?.abort();
        },
    };
}
