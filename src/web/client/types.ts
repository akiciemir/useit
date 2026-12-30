import type { Kind, Origin } from "../../types.ts";

export type { Kind, Origin };
export type Risk = "safe" | "warn";

export interface Status {
  version: string;
  home: string;
  total: number;
  byOrigin: Partial<Record<Origin, number>>;
  indexing: boolean;
}

export interface Topic {
  id: string;
  en: string;
  tr: string;
  covers: string;
  count: number;
}

export interface Group {
  id: string;
  en: string;
  tr: string;
  count: number;
  topics: Topic[];
}

export interface Row {
  id: string;
  kind: Kind;
  name: string;
  description: string;
  origin: Origin;
  repo: string;
  license: string;
  risk: Risk;
  installs: number;
  topics: string[];
}

export interface Page {
  total: number;
  page: number;
  pageSize: number;
  items: Row[];
}

export interface Detail {
  item: Row;
  text: string;
  files: { path: string; bytes: number }[];
  source: string;
  warnings: string[];
  changed: boolean;
  enabled: { target: string; exists: boolean };
}

export interface Config {
  mode: "enforce" | "suggest" | "off";
  injection: "warn" | "off";
}

export interface Plan {
  listed: number;
  repos: number;
  installed: number;
  estimatedBytes: number;
  destination: string;
}

export interface Download {
  state: "idle" | "running" | "stopping" | "done" | "failed";
  target: number;
  installed: number;
  added: number;
  reposDone: number;
  current: string;
  skipped: Record<string, number>;
  failed: Record<string, string>;
  message: string;
}
