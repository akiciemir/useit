export interface Filters {
  q: string;
  category: string;
  kind: string;
  origin: string;
  risk: string;
  page: number;
}

export interface Route extends Filters {
  view: "browse" | "download" | "settings";
  id: string;
}

export const NO_FILTERS: Filters = { q: "", category: "", kind: "", origin: "", risk: "", page: 1 };

const KINDS = ["skill", "agent"];
const ORIGINS = ["installed", "bundled", "downloaded"];
const RISKS = ["safe", "warn"];

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return "";
  }
}

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?", 2);
  const values = new URLSearchParams(query);
  const one = (name: string, allowed: string[]): string => allowed.find((value) => value === values.get(name)) ?? "";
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

export function filterQuery(filters: Filters): string {
  const values = new URLSearchParams();
  for (const name of ["q", "category", "kind", "origin", "risk"] as const) if (filters[name]) values.set(name, filters[name]);
  if (filters.page > 1) values.set("page", String(filters.page));
  return values.toString();
}

export function browseHash(filters: Filters, id = ""): string {
  const query = filterQuery(filters);
  return `#/${id ? `item/${encodeURIComponent(id)}` : ""}${query ? `?${query}` : ""}`;
}
