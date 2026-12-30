type Child = Node | string | false | undefined | Child[];
type Props = Record<string, string | number | boolean | undefined | ((event: never) => void)>;

// One by one: a call takes about 100,000 arguments, and a long text can have more nodes. Pass those as one array.
function addAll(element: Element, children: Child[]): void {
  for (const child of children) {
    if (Array.isArray(child)) addAll(element, child);
    else if (child !== false && child !== undefined) element.append(child);
  }
}

/** Builds one element. Strings become text nodes; functions become listeners; everything else is an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === "function") element.addEventListener(name, value as unknown as EventListener);
    else if (value !== undefined && value !== false) element.setAttribute(name, value === true ? "" : String(value));
  }
  addAll(element, children);
  return element;
}

export function fill(element: Element, ...children: Child[]): void {
  element.replaceChildren();
  addAll(element, children);
}

const ICONS = {
  search: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM11 11l3.5 3.5",
  close: "M3.5 3.5l9 9M12.5 3.5l-9 9",
  back: "M9.5 3 4.5 8l5 5",
  open: "M6 3l5 5-5 5",
  warn: "M8 2 1.5 13.5h13L8 2ZM8 6.5v3.5M8 12v.01",
  check: "M3 8.5 6.5 12 13 4.5",
  link: "M6.5 3.5h-3v9h9v-3M9.5 2.5h4v4M13.5 2.5 7.5 8.5",
  list: "M2 4h12M2 8h12M2 12h7",
  system: "M1.5 3h13v8h-13zM5.5 13.5h5",
  light: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1",
  dark: "M13.5 9.8A6 6 0 0 1 6.2 2.5a6 6 0 1 0 7.3 7.3Z",
};

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", `icon icon-${name}`);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}
