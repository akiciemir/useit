import { parseMarkdown, plain } from "../../../packages/markdown/index.js";
import { h } from "../dom.js";
import { currentLang, t } from "../texts/index.js";
// More nodes than a longer text can give would block the tab.
const MAX_TEXT = 150_000;
const TOO_LONG = {
    en: "This text is very long, so it is shown without formatting.",
    tr: "Bu metin çok uzun olduğu için biçimlendirilmeden gösteriliyor.",
};
export const slug = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
export function webAddress(href) {
    try {
        const url = new URL(href);
        return url.protocol === "https:" || url.protocol === "http:" ? url : undefined;
    }
    catch {
        return undefined;
    }
}
function jump(event, name) {
    event.preventDefault();
    const root = event.currentTarget.closest(".prose");
    const target = [...root?.querySelectorAll("[data-slug]") ?? []].find((each) => each.dataset["slug"] === name);
    target?.focus();
    target?.scrollIntoView();
}
function slugOf(href) {
    let name = href.slice(1);
    try {
        name = decodeURIComponent(name);
    }
    catch {
        // a "%" that is not an escape
    }
    return slug(name);
}
// The text already says where the link leads. The origin has look-alike letters in Punycode.
const showsHost = (text, href, url) => !url.username && !url.password && (text === url.host || (text === href && text.startsWith(url.origin)));
function link(node) {
    const { href } = node;
    // A link inside a link is not valid HTML.
    const children = inlines(node.children, true);
    if (href.startsWith("#")) {
        const name = slugOf(href);
        // Never the address as written: "#token=" and "#/settings" mean something to the page, also in a new tab.
        return [h("a", { href: `#${encodeURIComponent(name)}`, click: (event) => jump(event, name) }, children)];
    }
    const url = webAddress(href);
    const text = plain(node.children).trim();
    if (!url)
        return [h("span", {}, children), ...(text === href ? [] : [h("span", { class: "address" }, ` (${href})`)])];
    const anchor = h("a", { href: url.href, target: "_blank", rel: "noopener noreferrer" }, children);
    return showsHost(text, href, url) ? [anchor] : [anchor, h("span", { class: "address" }, ` (${url.host})`)];
}
function inlines(nodes, insideLink = false) {
    return nodes.flatMap((node) => {
        switch (node.type) {
            case "text": return [document.createTextNode(node.text)];
            case "code": return [h("code", {}, node.text)];
            case "break": return [h("br")];
            case "image": return [h("span", { class: "address" }, `[${t("image")}: ${[node.alt, node.href].filter(Boolean).join(", ")}]`)];
            case "link": return insideLink ? inlines(node.children, true) : link(node);
            case "strike": return [h("s", {}, inlines(node.children, insideLink))];
            default: return [h(node.type, {}, inlines(node.children, insideLink))];
        }
    });
}
const HEADINGS = ["h3", "h4", "h5", "h6", "h6", "h6"];
function block(node) {
    switch (node.type) {
        case "heading": {
            const tag = HEADINGS[node.level - 1] ?? "h6";
            return h(tag, { class: `level-${node.level}`, tabindex: -1, "data-slug": slug(plain(node.children)) }, inlines(node.children));
        }
        case "paragraph": return h("p", {}, inlines(node.children));
        case "code": return h("pre", { tabindex: 0 }, h("code", {}, node.text));
        case "quote": return h("blockquote", {}, renderBlocks(node.blocks));
        case "rule": return h("hr");
        case "list": {
            const items = node.items.map(({ checked, blocks }) => {
                // A list whose items are single lines needs no paragraphs.
                const children = blocks.flatMap((each, at) => (at === 0 && each.type === "paragraph" ? inlines(each.children) : [block(each)]));
                if (checked === undefined)
                    return h("li", {}, children);
                return h("li", { class: "task" }, h("input", { type: "checkbox", disabled: true, checked, "aria-label": plain(blocks[0]?.type === "paragraph" ? blocks[0].children : []) }), h("div", {}, children));
            });
            return node.ordered ? h("ol", { start: node.start }, items) : h("ul", {}, items);
        }
        case "table": {
            const cells = (tag, row) => row.map((cell, at) => h(tag, { class: node.align[at] ? `align-${node.align[at]}` : undefined, scope: tag === "th" ? "col" : undefined }, inlines(cell)));
            return h("div", { class: "table", tabindex: 0 }, h("table", {}, h("thead", {}, h("tr", {}, cells("th", node.head))), h("tbody", {}, node.rows.map((row) => h("tr", {}, cells("td", row))))));
        }
    }
}
export const renderBlocks = (blocks) => blocks.map(block);
export function renderText(text) {
    if (text.length <= MAX_TEXT)
        return renderBlocks(parseMarkdown(text));
    const lang = currentLang();
    return [h("p", { class: "note", lang }, TOO_LONG[lang]), h("pre", { tabindex: 0 }, text)];
}
