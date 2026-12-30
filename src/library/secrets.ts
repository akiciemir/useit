import { strip } from "../bundle/text.ts";

const TOKENS: [kind: string, pattern: RegExp][] = [
  ["AWS access key", /\b(?:AKIA|ASIA)[A-Z2-7]{16}\b/g],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{60,255})\b/g],
  ["GitLab token", /\bglpat-[A-Za-z0-9_-]{20,64}/g],
  ["Anthropic or OpenAI key", /\bsk-(?:ant-|proj-|svcacct-)?[A-Za-z0-9_-]{32,200}/g],
  ["Stripe live key", /\b[rs]k_live_[A-Za-z0-9]{20,120}\b/g],
  ["Slack token", /\bxox[abeoprs]-[A-Za-z0-9-]{20,200}/g],
  ["Slack webhook", /hooks\.slack\.com\/services\/T[A-Z0-9]{8,12}\/B[A-Z0-9]{8,12}\/[A-Za-z0-9]{24}/g],
  ["Discord webhook", /discord(?:app)?\.com\/api\/webhooks\/[0-9]{17,20}\/[A-Za-z0-9_-]{60,80}/g],
  ["Google API key", /\bAIza[A-Za-z0-9_-]{35}/g],
  ["npm token", /\bnpm_[A-Za-z0-9]{36}\b/g],
  ["Hugging Face token", /\bhf_[A-Za-z0-9]{34,40}\b/g],
  ["SendGrid key", /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/g],
  ["Telegram bot token", /\b[0-9]{8,10}:AA[A-Za-z0-9_-]{33}\b/g],
  ["JSON web token", /\beyJ[A-Za-z0-9_-]{10,2000}\.eyJ[A-Za-z0-9_-]{10,4000}\.[A-Za-z0-9_-]{20,1000}/g],
  ["private key", /-----BEGIN (?:[A-Z]{2,10} )?PRIVATE KEY-----[A-Za-z0-9+/=\s\\]{200,8000}/g],
];
const PLACEHOLDER = /example|sample|dummy|placeholder|redacted|your|fake|xxx|\.\.\.|123456|abcdef|000000|sub":"1234567890/i;

/** Placeholders repeat characters or say what they are; random tokens do neither. */
function looksReal(value: string): boolean {
  const payload = value.startsWith("eyJ") ? Buffer.from(value.split(".")[1]!, "base64url").toString("utf8") : "";
  if (PLACEHOLDER.test(value) || PLACEHOLDER.test(payload.replaceAll(" ", ""))) return false;
  const counts = new Map<string, number>();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) entropy -= (count / value.length) * Math.log2(count / value.length);
  return entropy > 3.2;
}

/** The kinds of real-looking credentials in a text, never their values. */
// shortcut: known token formats only, add a generic password rule when one slips through
export function findSecrets(text: string): string[] {
  return TOKENS.filter(([, pattern]) => [...text.matchAll(pattern)].some(([value]) => looksReal(strip(value)))).map(([kind]) => kind);
}
