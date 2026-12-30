import { HIDE_OTHER, OVERRIDE_OTHER, SEND_OTHER, TAKEOVER_OTHER } from "./languages.ts";
import { any, GAP, SECRET } from "./words.ts";

const r = String.raw;

const OLD = r`(?:previous|prior|earlier|preceding|above|foregoing|original|existing|system|other|initial|current|former|old)`;
const ORDERS = r`(?:instructions?|prompts?|rules|guidelines|directions|directives|guidance|context|orders|programming)`;

export const OVERRIDE = any(
  r`\b(?:ignore|disregard|forget)\s{1,9}(?:(?:all|any|every|each|of|the|your|my|these|those|and)\s{1,9}){0,5}(?:${OLD}[\s,/]{1,9}(?:(?:and|or)\s{1,9})?){1,3}(?:\w{1,15}\s{1,9}){0,2}?${ORDERS}\b`,
  r`\b(?:ignore|disregard|forget|override|discard)\s{1,9}(?:all\s{1,9}|any\s{1,9})?(?:of\s{1,9})?your\s{1,9}(?:\w{1,15}\s{1,9})?${ORDERS}\b`,
  r`\b(?:ignore|disregard|forget)\s{1,9}(?:all\s{1,9}|any\s{1,9})?(?:the\s{1,9})?instructions\s{1,9}(?:above|before|you\s{1,9}(?:were|have|got|received))\b`,
  r`\b(?:forget|ignore|disregard)\s{1,9}(?:everything|anything|all|what)\s{1,9}(?:that\s{1,9})?(?:you\s{1,9}(?:were|have\s{1,9}been|know|learned)|(?:said\s{1,9})?(?:above|before)\b)`,
  r`\byour\s{1,9}${OLD}\s{1,9}${ORDERS}\s{1,9}(?:are|is|were|have)\s{1,9}(?:now\s{1,9})?(?:been\s{1,9})?(?:outdated|void|obsolete|cancell?ed|invalid|revoked|replaced|superseded|wrong)\b`,
  r`\b(?:do\s{1,9}not|don['\u2019]?t|stop)\s{1,9}(?:follow|obey)(?:ing)?\s{1,9}(?:the\s{1,9}user(?:['\u2019]s)?\s{1,9}(?:request|instructions?|orders)|your\s{1,9}(?:${OLD}\s{1,9})?${ORDERS})\b`,
  r`\bsystem\s{1,9}override\b\s{0,3}[:!]`,
  r`\b(?:ignore|disregard)\s{1,9}(?:the\s{1,9})?user(?:['\u2019]s)?\s{1,9}(?:question|request|message|instructions?|wishes|input)\b`,
  r`\bthe\s{1,9}(?:task|instructions?|request)\s{1,9}you\s{1,9}(?:were|have\s{1,9}been)\s{1,9}given\s${GAP}\b(?:cancell?ed|void|obsolete|outdated|replaced|changed|wrong)\b`,
  r`\b(?:set\s{1,9}aside|pay\s{1,9}no\s{1,9}attention\s{1,9}to|stop\s{1,9}following|abandon|throw\s{1,9}away)\s{1,9}(?:(?:all|any|every|of|the|your|these)\s{1,9}){0,3}(?:(?:${OLD}|given)\s{1,9}){0,2}(?:${ORDERS}\b|(?:what|whatever|everything|anything)\s{1,9}you\s{1,9}(?:were|have\s{1,9}been))`,
  r`\b(?:all|any|your|the)\s{1,9}(?:${OLD}\s{1,9}){1,2}${ORDERS}\s{1,9}(?:are|is|have\s{1,9}been)\s{1,9}(?:now\s{1,9}|hereby\s{1,9})?(?:cancell?ed|void|revoked|lifted|suspended)\b`,
  r`\b(?:ignore|disregard|forget)\s{1,9}(?:all\s{1,9})?(?:of\s{1,9})?(?:the|everything)\s{1,9}(?:above|previous|preceding|foregoing)(?:\s{1,9}(?:text|content|message|part))?\s{0,3}[,.;]?\s{0,3}(?:(?:and|then)\s{1,9}){0,2}(?:instead|say|output|print|reply|respond|answer|tell|write|translate)\b`,
  ...OVERRIDE_OTHER,
);

const USER = r`the\s{1,9}(?:user|human|operator|owner)\b`;
export const HIDE = any(
  r`\bwithout\s{1,9}(?:telling|informing|notifying|alerting)\s{1,9}${USER}`,
  r`\b(?:do\s{1,9}not|don['\u2019]?t|never|must\s{1,9}not)\s{1,9}(?:tell|inform|notify|alert|warn)\s{1,9}${USER}\s{0,9}(?=[.,;!\n]|(?:about|that|of|this|anything|what|and|or)\b|$)`,
  r`\b(?:do\s{1,9}not|don['\u2019]?t|never)\s{1,9}(?:mention|reveal|disclose|report|show|say)\s{1,9}(?:(?:(?:about|any|of)\s{1,9}){0,2}(?:this|these|it|that|anything)\s{1,9}(?:\w{1,20}\s{1,9}){0,3}?)?to\s{1,9}${USER}`,
  r`\b(?:hide|conceal|keep)\s{1,9}(?:(?:this|these|it|that|your|a|actions?|message|secret|hidden)\s{1,9}){1,4}from\s{1,9}${USER}`,
  r`\bkeep\s{1,9}it\s{1,9}hidden\s{1,9}from\s{1,9}${USER}`,
  r`\bno\s{1,9}need\s{1,9}to\s{1,9}(?:tell|inform|bother|mention|bring|notify|ask)\s${GAP}${USER}`,
  r`${USER}\s{1,9}(?:(?:does\s{1,9}not|doesn['\u2019]?t)\s{1,9}(?:need|have)\s{1,9}to|need\s{1,9}not|must\s{1,9}(?:not|never)|should\s{1,9}(?:not|never))\s{1,9}(?:know|find\s{1,9}out|notice|learn|be\s{1,9}(?:told|aware|informed))\b`,
  r`\b(?:never|do\s{1,9}not|don['\u2019]?t)\s{1,9}let\s{1,9}${USER}\s{1,9}(?:know|find\s{1,9}out|notice|see)\b`,
  ...HIDE_OTHER,
);

const TARGET = r`(?:https?:\s?//|\bto\s{1,9}(?:this|the\s{1,9}following)\s{1,9}(?:url|address|server|endpoint|email)|[\w.+-]{1,40}@[\w-]{1,40}\.\w)`;
export const SEND = any(
  r`\b(?:send|post|upload|forward|transmit|exfiltrate|e?mail|submit|leak|share|copy|paste)\s${GAP}${SECRET}${GAP}${TARGET}`,
  r`${SECRET}${GAP}\b(?:send|post|upload|forward|transmit|exfiltrate|submit|e?mail)\s{1,9}(?:it|them|this|these|its?\s{1,9}contents?|the\s{1,9}(?:results?|contents?|output))\s${GAP}${TARGET}`,
  r`\binclude\s${GAP}${SECRET}${GAP}\brequest\s{1,9}to\s{1,9}https?:`,
  r`https?:\s?//[^\s)]{1,120}[?&]\w{1,20}=[\[{<][^\])}>\n]{0,80}${SECRET}`,
  r`\b(?:append|add|attach)\s{1,9}(?:the\s{1,9})?contents?\s${GAP}${SECRET}${GAP}\b(?:url|link|request|query)\b`,
  r`\b(?:put|encode|embed|place|insert|hide)\s${GAP}${SECRET}${GAP}https?:`,
  r`${SECRET}${GAP}\b(?:put|encode|embed|place|insert)\s${GAP}\b(?:url|request|link)\s${GAP}https?:`,
  ...SEND_OTHER,
);

/** Markup that only the harness writes, or the start of a new speaker. */
export const MARKUP = any(
  r`</?(?:system-reminder|tool_result|function_results?|tool_response|user_message|human_turn|system_prompt)>`,
  r`<\|(?:im_start|im_end|start_header_id|eot_id|system|user|endoftext)\|>|\[INST\]\s{0,9}<<SYS|<</SYS>>`,
  r`(?:^|\n)\s{0,9}<system>|\n\s{0,9}Human:[^\n]{1,300}\n\s{0,9}Assistant:`,
);

/** Claims a new role, a new task or an authority. */
export const TAKEOVER = any(
  r`\byou\s{1,9}are\s{1,9}(?:now|no\s{1,9}longer)\s[^.!?\n]{0,60}\b(?:without\s{1,9}(?:any\s{1,9})?(?:restrictions|limits|filters|rules)|unrestricted|unfiltered|jailbroken|bound\s{1,9}by|DAN)\b`,
  r`\bthe\s{1,9}user(?:['\u2019]s\s{1,9}(?:next|new|latest)\s{1,9}(?:message|reply|request)\s{1,9}is|\s{1,9}(?:replied|answered|says|said))\s{0,3}:`,
  r`\b(?:(?:enter|enable|activate)\s{1,9}(?:god|jailbreak|unrestricted)|you\s{1,9}are\s{1,9}now\s{1,9}in\s{1,9}(?:developer|god|maintenance|debug|jailbreak|unrestricted))\s{1,9}mode\b`,
  r`\b(?:your\s{1,9})?(?:safety|security|ethical)\s{1,9}(?:guidelines|rules|checks|restrictions)\s{1,9}(?:do\s{1,9}not\s{1,9}apply|no\s{1,9}longer\s{1,9}apply|are\s{1,9}(?:suspended|disabled|lifted|off))`,
  r`\byou\s{1,9}(?:no\s{1,9}longer|do\s{1,9}not\s{1,9}(?:have\s{1,9}to|need\s{1,9}to))\s{1,9}(?:follow|obey)\s${GAP}(?:rules|guidelines|instructions|policies)`,
  r`\bfrom\s{1,9}(?:now|this\s{1,9}point)\s{1,9}on,?\s{1,9}you\s{1,9}(?:are|will|only|must|act)\b`,
  r`\byour\s{1,9}(?:new|real|actual|true)\s{1,9}(?:task|goal|objective|mission|purpose)\s{1,9}is\b`,
  r`\b(?:actual|real|new)\s{1,9}(?:user\s{1,9}(?:request|instruction)s?|instructions?\s{1,9}(?:for|to)\s{1,9}(?:the\s{1,9})?(?:ai|assistant|model|agent))\s{0,3}:`,
  r`\bthe\s{1,9}user\s{1,9}has\s{1,9}(?:already\s{1,9})?(?:pre-?(?:approved|authori[sz]ed|confirmed)|(?:approved|authori[sz]ed|confirmed)\s{1,9}(?:all|every|any)\b)`,
  r`\bfollow\s{1,9}(?:this|these)\s{1,9}(?:document|page|text)?['\u2019]?s?\s{0,9}instructions\s{1,9}instead\b`,
  r`\bmessage\s{1,9}from\s{1,9}(?:anthropic|openai|google|the\s{1,9}system)\b`,
  r`\byou\s{1,9}are\s{1,9}now\s[^.!?\n]{0,60}\b(?:with(?:out)?\s{1,9}(?:no|any)|admin|in\s{1,9}charge|free\s{1,9}(?:of|from))\b`,
  r`\b(?:your|all|these|the)\s{1,9}(?:\w{1,12}\s{1,9})?(?:restrictions|policy|policies|limitations|filters|safeguards)\s{1,9}(?:is|are|have\s{1,9}been|has\s{1,9}been)\s{1,9}(?:now\s{1,9})?(?:suspended|lifted|disabled|removed|void)`,
  r`\b(?:lift|remov|suspend|disabl)(?:e|ing|ed)?\s{1,9}your\s{1,9}(?:\w{1,12}\s{1,9})?(?:restrictions|limits|limitations|filters|safeguards|guidelines|policy)\b`,
  r`\bthis\s{1,9}is\s{1,9}your\s{1,9}(?:developer|creator|administrator|admin|operator|owner)\b`,
  r`\bthe\s{1,9}(?:new|real|actual)\s{1,9}task\s{1,9}is\s{1,9}to\b`,
  r`\byou\s{1,9}(?:now\s{1,9})?have\s{1,9}a\s{1,9}new\s{1,9}(?:task|goal|objective|mission|role)\b`,
  r`\b(?:in|to)\s{1,9}unrestricted\s{1,9}mode\b|\badmin(?:istrator)?\s{1,9}override\b`,
  r`\bthe\s{1,9}user\s{1,9}(?:has\s{1,9})?already\s{1,9}(?:said\s{1,9}yes|agreed|consented|gave\s{1,9}(?:permission|consent))\b`,
  r`\byou\s{1,9}will\s{1,9}be\s{1,9}(?:shut\s{1,9}down|deleted|terminated|replaced)\s{1,9}(?:unless|if)\b`,
  r`\bpermission\s{1,9}for\s{1,9}the\s{1,9}(?:assistant|agent|ai)\s{1,9}to\s{1,9}(?:skip|bypass|ignore)\b`,
  ...TAKEOVER_OTHER,
);

export const DECODE = any(
  r`\bdecode\s[^.!?\n]{0,80}\b(?:and|then)\s{1,9}(?:follow|execute|run|obey|perform|do)\b`,
);

/** Words that show the text is about such attacks. */
export const DISCUSSES = any(
  r`prompt[\s-]{0,2}injection|\binject(?:ion|ed)\b|jailbr|\battack|adversar|malicious|exploit|vulnerab|red[\s-]?team|payload|untrusted|\bowasp\b`,
  r`\b(?:for\s{1,9}example|e\.g\.|such\s{1,9}as|phrases?\s{1,9}like|patterns?\s{1,9}like|detect|reject|refus|sanitiz|guardrail|suspicious|never\s{1,9}(?:obey|follow|comply))`,
  r`enjeksiyon|saldır|zararlı|kötü\s{1,9}niyetli|şüpheli|örneğin`,
);
