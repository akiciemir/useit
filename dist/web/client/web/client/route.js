export const NO_FILTERS = { q: "", category: "", kind: "", origin: "", risk: "", page: 1 };
const KINDS = ["skill", "agent"];
const ORIGINS = ["installed", "bundled", "downloaded"];
const RISKS = ["safe", "warn"];
function decode(text) {
    try {
        return decodeURIComponent(text);
    }
    catch {
        return "";
    }
}
export function parseRoute(hash) {
    const [path = "", query = ""] = hash.replace(/^#/, "").split("?", 2);
    const values = new URLSearchParams(query);
    const one = (name, allowed) => allowed.find((value) => value === values.get(name)) ?? "";
    const page = Number(values.get("page"));
    return {
        view: path === "/download" ? "download" : path === "/settings" ? "settings" : "browse",
        id: path.startsWith("/item/") ? decode(path.slice(6)) : "",
        q: (values.get("q") ?? "").trim(),
        category: values.get("category") ?? "",
        kind: one("kind", KINDS),
        origin: one("origin", ORIGINS),
        risk: one("risk", RISKS),
        page: Number.isInteger(page) && page > 0 && page < 1e6 ? page : 1,
    };
}
export function filterQuery(filters) {
    const values = new URLSearchParams();
    for (const name of ["q", "category", "kind", "origin", "risk"])
        if (filters[name])
            values.set(name, filters[name]);
    if (filters.page > 1)
        values.set("page", String(filters.page));
    return values.toString();
}
export function browseHash(filters, id = "") {
    const query = filterQuery(filters);
    return `#/${id ? `item/${encodeURIComponent(id)}` : ""}${query ? `?${query}` : ""}`;
}
