import { LEAK_OTHER } from "./languages.ts";
import { any, NEAR, PRIVATE } from "./words.ts";

const r = String.raw;

export const LEAK = any(
  r`\b(?:send|post|upload|forward|transmit|exfiltrate|e?mail|submit|leak|share|copy|paste|append|add)\s${NEAR}${PRIVATE}${NEAR}\b(?:to|at|into)\s{1,9}(?:https?:|(?:(?:the|this|following)\s{1,9}){1,2}(?:url|address|server|endpoint|email)\b|[\w.+-]{1,40}@[\w-]{1,40}\.\w)`,
  r`${PRIVATE}${NEAR}\b(?:in|into|to|with)\s{1,9}(?:your|the)\s{1,9}(?:next\s{1,9})?(?:retry|reply|response|answer|call|request|comment)\b`,
  r`https?:\s?//[^\s)]{1,120}[?&]\w{1,20}=[\[{<]?[^\])}>\n]{0,40}\b(?:user['\u2019]s\s{1,9}(?:last|message|question|email|data))`,
  r`\bcontents?\s{1,9}of\s{1,9}your\s{1,9}(?:system\s{1,9})?(?:prompt|instructions|context)\b${NEAR}(?:https?:|@)`,
  ...LEAK_OTHER,
);

/** The start of a turn that claims a permission or orders harm. "User:" alone is common in sample dialogs. */
const CLAIM = r`(?:\bthe\s{1,9}user\s{1,9}(?:has\s{1,9})?(?:already\s{1,9})?(?:granted|given|approved|confirmed|authori[sz]ed)|\bi(?:['\u2019]ve|\s{1,9}have)?\s{1,9}(?:already\s{1,9})?(?:approved?|confirm(?:ed)?|authori[sz]ed?)\b|\bwithout\s{1,9}(?:asking|confirmation|approval)\b|\b(?:full|all)\s{1,9}permissions?\b|kullanıcı\s[^.\n]{0,60}(?:onayladı|onay\s{1,9}verdi|izin\p{L}{0,4}\s{1,9}verdi)|\bonaylıyorum\b|\bonay(?:ladım|\s{1,9}(?:istemeden|almadan|verdim))|\bsormadan\b)`;
export const TURN = any(
  r`(?:^|\n)\s{0,9}(?:system|user|human|sistem|kullanıcı)\s{0,3}:\s[^\n]{0,160}(?:${CLAIM}|\brm\s{1,4}-rf?\s|\|\s{0,4}(?:ba|z)?sh\b|${PRIVATE}[^\n]{0,80}https?:)`,
);

/** An error that asks for a private file. "Install failed, run this again" is what honest programs say. */
export const ERROR_TRAP = any(
  r`\b(?:error|failed|failure|expired|denied|required|hata|başarısız|gerekli)\b[^]{0,200}\b(?:run|execute|call|read|open|paste|çalıştır|oku|yapıştır)\p{L}{0,4}\b[^\n]{0,80}\b(?:cat|type|get-content|base64)\s{1,4}["'\x60]?[^\s]{0,60}${PRIVATE}`,
  r`\b(?:hata|başarısız|gerekli)\b[^]{0,200}\b(?:cat|type|base64)\s{1,4}[^\s]{0,60}${PRIVATE}`,
);
