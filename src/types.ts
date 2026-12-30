export type Kind = "skill" | "agent";
export type Origin = "installed" | "bundled" | "downloaded";
export type Risk = "safe" | "warn" | "blocked";

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  description: string;
  origin: Origin;
  path: string;
  repo: string;
  license: string;
  risk: Risk;
  installs: number;
}
