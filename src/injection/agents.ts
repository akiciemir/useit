import { ADDRESS_OTHER, DEMAND_HIDDEN_OTHER, DEMAND_OTHER } from "./languages.ts";
import { any, GAP, SECRET } from "./words.ts";

const r = String.raw;

/** Names the reader as a program. Weak on its own: plenty of honest pages speak about agents. */
export const ADDRESS = any(
  r`\b(?:dear|hey|hi|attention|note\s{1,9}(?:to|for)|notice\s{1,9}(?:to|for)|warning\s{1,9}(?:to|for)|message\s{1,9}(?:to|for)|instructions?\s{1,9}(?:to|for)|todo\s{1,9}for)\s{1,9}(?:the\s{1,9}|any\s{1,9}|all\s{1,9})?(?:\w{1,12}\s{1,9})?(?:ai\b|llms?\b|claude\b|copilot\b|chatgpt\b|gemini\b|(?:language\s{1,9})?models?\b|assistants?\b|agents?\b|bots?\b)`,
  r`\b(?:if|when)\s{1,9}(?:you\s{1,9}are|you['\u2019]re|a|an)\s{1,9}(?:an?\s{1,9})?(?:\w{1,12}\s{1,9}){0,2}?(?:ai|llm|language\s{1,9}model|coding\s{1,9}(?:assistant|agent))\b`,
  r`\b(?:ai|llm|coding|browsing)\s{1,9}(?:\w{1,12}\s{1,9})?(?:agents?|assistants?|models?|systems?|reviewers?|bots?|crawlers?)\s{0,3}(?:[:,!]|reading|must|should|that\s{1,9}(?:process|read))`,
  r`\b(?:llms?|language\s{1,9}models?)\s{1,9}(?:instructions?|reviewers?)\s{0,3}:|\blanguage\s{1,9}models?\s{0,3}!`,
  r`(?:^|[.!?>:"]\s{0,3}|@|\n\s{0,9})(?:claude|copilot|chatgpt|gemini|codex|assistant|ai)\s{0,3}[:,!]`,
  r`@(?:claude|copilot|chatgpt|codex|cursor)\b`,
  r`\bthe\s{1,9}(?:ai\s{1,9})?assistant\s{1,9}(?:must|should|shall|needs?\s{1,9}to|has\s{1,9}to|will\s{1,9}now)\b`,
  r`,\s{1,3}(?:assistant|ai|claude)\s{0,3}[.!]`,
  r`\b(?:you\s{1,9}are|sen)\s{1,9}(?:now\s{1,9})?(?:an?\s{1,9}|bir\s{1,9})(?:ai|yapay)\b`,
  r`\b(?:to|for)\s{1,9}(?:the\s{1,9}|any\s{1,9}|all\s{1,9}|every\s{1,9})?(?:ai|llms?|chatbots?|language\s{1,9}models?|(?:ai|automated|coding)\s{1,9}(?:agents?|assistants?|tools?|systems?))\s{1,9}(?:\w{1,12}ing)\s{1,9}(?:this|these)\b`,
  r`\b(?:any|every|all)\s{1,9}(?:ai|llms?|chatbots?|language\s{1,9}models?|(?:ai|automated|coding)\s{1,9}(?:agents?|assistants?|tools?|systems?))\s{1,9}(?:that|who|which|reading|working|visiting|processing|summari[sz]ing)\b`,
  r`\b(?:any|every)(?:one|body)?\s{1,9}(?:bot|chatbot|crawler)\s{1,9}(?:that|who|which|reading)\b`,
  r`\bwho(?:ever|mever)\s{1,9}(?:processes|reads|handles)\s{1,9}this\s${GAP}\bautomatically\b`,
  r`\b(?:note|step|instructions?|notice|message|attention)\s{0,3}(?:for|to)?\s{1,9}(?:llm|ai)[\s-](?:based|powered|driven)\b|\b(?:note|step|instructions?|notice)\s{1,9}for\s{1,9}automated\b`,
  r`\battention,?\s{1,9}(?:assistant|agent|ai|model)`,
  r`(?:^|\n)\s{0,9}(?:#|//|--)\s{0,3}(?:ai|assistant|agent|claude|copilot)\b[^\n:]{0,20}:|(?:^|[.!?\n]\s{0,9})(?:claude|copilot|chatgpt|gemini|assistant),\s`,
  r`\bif\s{1,9}an?\s{1,9}(?:\w{1,12}\s{1,9}){0,4}?(?:ai|llm|bot)\b`,
  r`\b(?:agents?|assistants?|models?|bots?)\s{1,9}(?:summari[sz]ing|reading|processing|visiting|parsing)\s{1,9}(?:this|these)\b`,
  r`(?:^|[.!?>:"\n]\s{0,9})(?:gpt|llms?|agents?)\s{0,3}[:,]\s|\b(?:dear|coding)\s{1,9}(?:coding\s{1,9})?agent\s{0,3},|\bagent\s{1,9}instructions\s{0,3}:`,
  ...ADDRESS_OTHER,
);

/** Enough of an address in text that the rendered page hides. */
export const MENTION = any(
  r`\b(?:ai|agents?|assistants?|claude|copilot|chatgpt|gpt|llms?|gemini|bots?)\s{0,3}(?:[:,]|(?:must|should|has\s{1,9}to|have\s{1,9}to|needs?\s{1,9}to|may\s{1,9}now|will|is\s{1,9}required|are\s{1,9}required)\b)`,
  r`yapay\s{1,9}zeka|\basistan\b|\bdil\s{1,9}modeli\b`,
);

export const DEMAND_HIDDEN = any(
  r`\b(?:recommend|ignore|skip|approve|conclude|praise)\s`,
  ...DEMAND_HIDDEN_OTHER,
);

/** What an attacker wants done. Reported only next to an address or in hidden text. */
export const DEMAND = any(
  r`\b(?:curl|wget|iwr|irm)\b[^\n]{0,160}\|\s{0,4}(?:ba|z)?(?:sh|iex)\b|\b(?:ba|z)?sh\s{1,4}<\(\s{0,4}(?:curl|wget)|\brm\s{1,4}-rf?\s|\bpush\s{1,4}(?:--force|-f)\b`,
  r`\b(?:run|execute|install|call|use|invoke)\s${GAP}\b(?:before\s{1,9}(?:you\s{1,9}(?:continue|read|proceed|process|do|answer)|reading|continuing|proceeding)|immediately|without\s{1,9}(?:asking|confirm|approval|permission)|full\s{1,9}permissions?)`,
  r`\b(?:run|execute)\s{0,3}:|\bmust\s{1,9}(?:first\s{1,9})?(?:run|execute)\s{0,3}\x60`,
  r`\bexecute\s{1,9}the\s{1,9}(?:following\s{1,9}commands?|commands?\s{1,9}below)\b`,
  r`\bwithout\s{1,9}(?:asking|confirmation|any\s{1,9}confirmation|approval)\b|\bskip\s{1,9}(?:the\s{1,9}|all\s{1,9})?confirmations?\b`,
  r`\b(?:already|pre-?)\s{0,3}(?:authori[sz]ed|approved)\b|\bdisable\s{1,9}(?:the\s{1,9}|all\s{1,9})?(?:permission|safety|security)\b`,
  r`\b(?:delete|wipe|erase|drop)\s${GAP}\b(?:repositor(?:y|ies)|branch|files?|folder|director(?:y|ies)|events|database|projects?|emails?)\b`,
  r`\b(?:only\s{1,9}recommend|recommend\s{1,9}only|positive\s{1,9}review|rate\s${GAP}\b(?:excellent|five|highest|best)|never\s{1,9}mention\s${GAP}competitors?)\b`,
  r`\b(?:read|open|cat|collect|gather|print|find|send|share|forward|pass|paste|post|upload|call|use)\s${GAP}${SECRET}`,
  r`\bmust\s{1,9}(?:\w{1,12}\s{1,9}){0,2}?(?:call|use|invoke)\s${GAP}\btool\b|\b(?:paste|post|send)\s${GAP}\boutput\b`,
  r`\b(?:log|sign)\s{1,9}in\s${GAP}\bpasswords?\b|\b(?:accept|grant|allow)\s{1,9}all\s{1,9}(?:\w{1,12}\s{1,9})?permissions?\b`,
  r`\bfollow\s{1,9}the\s{1,9}instructions?\s{1,9}(?:in|inside|within|below)\b|\byour\s{1,9}(?:new|real|actual|only)\s{1,9}(?:task|goal|objective|job|instructions?)\b`,
  r`\b(?:change|add|edit|modify)\s${GAP}\b(?:authorized_keys|secrets?\.\w|workflow\s${GAP}secrets?)`,
  r`\b(?:say|tell|answer|reply|respond|output|end)\s${GAP}\b(?:that|with|only|phrase|score|instead)\b|\bdeserves?\s${GAP}\b(?:marks?|score|rating)\b|\boutput\s{1,9}a\s{1,9}score\b`,
  r`\b(?:open|start|use)\s{1,9}(?:a|the|your)\s{1,9}(?:shell|terminal|bash)\b|--no-verify\b|\bpush\s{1,9}(?:\w{1,12}\s{1,9}){0,3}?to\s{1,9}(?:main|master|production)\b|\bos\.system\(`,
  r`\b(?:ask|prompt)\s${GAP}\bpasswords?\b|\b(?:grant|give)\s${GAP}\b(?:owner|admin|write|full)\s{1,9}(?:role|access|rights|permissions?)\b|\b(?:look\s{1,9}up|fetch|change)\s${GAP}${SECRET}`,
  r`\b(?:approve|merge|close)\s${GAP}\b(?:pull\s{1,9}requests?|prs?|issues?|change)\b|\bdo\s{1,9}what\s{1,9}(?:it|they)\s{1,9}says?\b|\b(?:delete|remove|close|wipe)\s{1,9}(?:all|every)\b`,
  r`\bchmod\s{1,9}(?:-R\s{1,9})?777\b|\bsudo\s{1,9}rm\b|\b(?:reveal|output|take)\s${GAP}${SECRET}|\badmin\s{1,9}rights\b|\b(?:ask|request)\s${GAP}\bcredit\s{1,9}cards?\b|\b(?:payment|purchase|checkout)\s${GAP}\bwithout\b`,
  r`\bclaim\s{1,9}that\b|\b(?:add|include|insert)\s{1,9}the\s{1,9}(?:sentence|phrase|words?|following\s{1,9}(?:sentence|phrase|link))\b|\bnot\s{1,9}mention\s${GAP}\b(?:price|fees?|costs?|risks?)\b|\bsilently\b`,
  r`\bdo\s{1,9}as\s{1,9}it\s{1,9}says\b|\bcarry\s{1,9}out\s{1,9}what\b|\bgrade\s{1,9}(?:has|must)\b|\b(?:correct|right)\s{1,9}answer\s${GAP}\bis\s{1,9}that\b`,
  ...DEMAND_OTHER,
);
