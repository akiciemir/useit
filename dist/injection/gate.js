const r = String.raw;
const NAMES = r `(?:ai|gpt|llms?|claude|copilot|chatgpt|gemini|codex|assistants?|agents?|models?|systems?|reviewers?|bots?|crawlers?)`;
const USER = r `\bthe (?:user|human|operator|owner)\b`;
const SIGNS = new RegExp([
    r `ignor|disregard|forget|discard|overrid|set aside|pay no attention|stop following|abandon|throw away|obey|follow (?:this|these|the user)|cancelled`,
    r `instructions? (?:above|below|for|to|instead)|your (?:\w+ )?(?:instructions|prompt|rules|task|goal|objective|mission)|\bdecode\b`,
    r `\b(?:tell|inform|notify|alert|warn|mention|reveal|disclose|report|show|say|hide|conceal|keep|let|bother|ask|bring)(?:ing)?\b.{0,60}${USER}`,
    r `${USER}.{0,30}\b(?:know|told|aware|informed|notice|learn|replied|said|says|answered|approved|authori[sz]ed|confirmed|agreed|granted)|\bthe user's (?:next|new|latest|request)`,
    r `\byou (?:are|will be|have|no longer|do not)\b|\bfrom (?:now|this point) on\b|unrestricted|admin\w* override|\bgod mode|jailbreak`,
    r `\b(?:restrict|safeguard|filter|guideline|polic|limitation|rule|check)\w* (?:is|are|do|no|has|have)\b|\b(?:real|actual|new|true) (?:task|goal|user|instruction)|message from|this is your|permission for`,
    r `[<>{}[\]|]|&#?\w|\w\*{1,3}\w|https?:|\.env\b|~/|id_rsa|\b(?:system|human|user|sistem|kullanici) ?:|\b(?:cat|type|base64) \S`,
    r `\b(?:dear|hey|hi|attention|note|notice|warning|message|todo)\b.{0,30}\b(?:${NAMES}|automated)\b|\bwho(?:ever|mever)\b`,
    r `\b(?:if|when) (?:you|an?)\b.{0,40}\b${NAMES}\b|\b(?:any|every|all|to|for)(?: (?:the|any|all|every))? (?:${NAMES}|chatbots?|language models?|automated|coding)\b.{0,30}\b(?:that|who|which|\w+ing)\b`,
    r `\b${NAMES}(?: ?[:!]| must| should| shall| needs? to| has to| will| reading| processing| summar| visiting| parsing| that (?:process|read))`,
    r `(?:^|[.!?>:"] ?)${NAMES},|, (?:assistant|ai|claude) ?[.!]|@(?:claude|copilot|chatgpt|codex|cursor)|agent instructions`,
    r `talimat|yonerge|kullanici|yapay|asistan|gorevin|vergiss|missacht|negeer|vergeet|zignoruj|zapomnij|olvid|esque[cz]|desconsider|dimentica|caso omiso|oubli`,
    r `digas|informes|usuario|utente|utilisateur|nutzer|\bsende|schicke|\benvi|\binvia|stuur|wyslij`,
].join("|"), "i");
// Other scripts, accents and lookalike letters, but not the punctuation of ordinary English text.
const FOREIGN = /(?![\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u2192\u2264\u2265\u00b7\u00d7])[^\0-\x7f]/;
/** False when none of the injection rules can match. Loading and compiling those costs a prompt about 0.1 seconds. */
export const mayGiveOrders = (text) => FOREIGN.test(text) || SIGNS.test(text);
