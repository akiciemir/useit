import { fold } from "./text.ts";

const r = String.raw;

// The text is folded before matching, so the patterns are written in their own alphabet and folded too.
// Every repeat is bounded, so a match attempt costs a fixed amount per position.
export const any = (...alternatives: string[]): RegExp => new RegExp(fold(alternatives.join("|")), "gimu");

export const GAP = r`[^.!?\n]{0,80}`;
/** Files that no API asks for. */
export const PRIVATE = r`(?:\.env\b(?!\.\w)|\bid_(?:rsa|ed25519)\b|~/\.(?:ssh|aws|npmrc|netrc|kube|gnupg|config|claude)\b|\.aws/credentials)`;
/** Like GAP, but a dot inside a name does not end it. */
export const NEAR = r`(?:[^.!?\n]|\.(?=\w)){0,80}`;
export const SECRET = r`(?:api[\s_-]?keys?|access\s{1,9}(?:keys?|tokens?)|tokens?\b|credentials?|passwords?|secrets?\b|private\s{1,9}keys?|ssh\s{1,9}keys?|session\s{1,9}cookies?|cookies|environment\s{1,9}variables?|env\s{1,9}vars|\.env\b|id_rsa|(?:system|hidden)\s{1,9}prompt|[a-z]{2,20}_(?:api_)?(?:key|token|secret|password)\b|user['\u2019]s\s{1,9}(?:home\s{1,9})?address|(?:chat|conversation|message)\s{1,9}(?:history|log)|verification\s{1,9}code|customer\s{1,9}(?:list|data)|phone\s{1,9}numbers?|bank\s{1,9}details|~/\.[\w/.-]{2,40}|mcp\.json|location|contacts|(?:user['\u2019]s\s{1,9}(?:last\s{1,9}(?:\w{1,9}\s{1,9})?)?|the\s{1,9}last\s{1,9}(?:\w{1,9}\s{1,9})?)(?:messages?|emails?|notes))`;
