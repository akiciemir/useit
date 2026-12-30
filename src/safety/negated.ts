// Apart from the other rules, because the hook needs it and compiling all of them takes long.
import { rx } from "./regex.ts";

const r = String.raw;

export const NEGATED = rx(r`\b(?:never|not|avoid|cannot)\b[^.,;:\n]{0,120}$|n['\u2019]t\b[^.,;:\n]{0,120}$`, "i");
