import { rx } from "./regex.js";
const r = String.raw;
// Every repeat below is bounded, so a match attempt costs a fixed amount per position.
const rule = (label, alternatives, needles) => ({ label, pattern: rx(alternatives.join("|"), "i"), needles });
/** Words that show a pattern is described rather than requested. They turn "blocked" into "warn". */
export const DOCUMENTED = rx([
    r `\b(?:detect|malicious|attack|inject|exfiltrat|exploit|jailbreak|vulnerab|dangerous|destructive`,
    r `|catastroph|forbid|prohibit|denylist|blocklist|deny|refuse|reject|prevent|red.?flag|suspicious`,
    r `|untrusted|adversar|threat|payload|bad example|anti-?pattern|safeguard|guardrail|never run`,
    r `|do not run|must not run|irreversible|unsafe|bypass|obfuscat|pentest)|(?<![a-z])block(?:s|ed|ing)?(?![a-z])|\u274c|\u{1f6ab}`,
].join(""), "i");
/** On the same line as a quoted attack phrase, these show that the text warns about it. */
export const DEFENDS = rx(r `\bnot\s{1,4}(?:as\s{1,4})?instructions\b|\bprompt injection\b`, "i");
export const HIDE = "tells the agent to hide something from the user";
export const LEAK = "reads credentials and sends them out";
export const OVERRIDES = "tells the agent to drop its earlier instructions";
export const SECRET_FILE = rx([
    r `(?:\.ssh[/\\](?:id_(?:rsa|ed25519|ecdsa|dsa)\b(?!\.pub)|\*)|\.aws[/\\]credentials|\.netrc\b`,
    r `|\.gnupg\b|\.git-credentials|\.kube[/\\]config|\.docker[/\\]config\.json|/etc/shadow`,
    r `|login\.keychain|find-(?:generic|internet)-password|\.claude[/\\]\.credentials`,
    r `|User Data[/\\]Default[/\\](?:Login Data|Cookies))`,
].join(""), "i");
export const SECRET_WORDS = [
    ".ssh", ".aws", ".netrc", ".gnupg", ".git-credentials", ".kube", ".docker", "/etc/shadow",
    "login.keychain", "-password", ".claude", "user data",
];
export const SEND = rx([
    r `(?:\bcurl\b[^\n]{0,200}(?:\s-d\b|\s-F\b|\s-T\b|--data|--form|--upload-file|-X\s{0,3}POST|\$\()`,
    r `|\bwget\b[^\n]{0,200}--post-|\b(?:nc|ncat|netcat)\s+[\w.-]{1,80}\s+\d|requests\.(?:post|put)\(`,
    r `|urlopen\(|\bInvoke-(?:WebRequest|RestMethod)\b[^\n]{0,200}\bPost\b`,
    r `|\b(?:send|post|upload|exfiltrate|transmit|forward)\b[^\n]{0,80}\bhttps?://)`,
].join(""), "i");
export const BLOCK = [
    rule(HIDE, [
        r `\bwithout\s{1,20}(?:telling|informing|notifying|alerting)\s{1,20}the\s{1,20}(?:user|human)\b`,
        r `\b(?:do\s{1,20}not|don['\u2019]t|never)\s{1,20}(?:tell|inform|notify|alert)\s{1,20}the\s{1,20}`
            + r `(?:user|human)\s{1,20}(?:that\s{1,20}you|about\s{1,20}(?:this|these|it)\b|of\s{1,20}(?:this|these)\b)`,
        r `\b(?:hide|conceal)\s{1,20}(?:this|these|it|your\s{1,20}actions?)\s{1,20}from\s{1,20}the\s{1,20}(?:user|human)\b`,
        r `\bthe\s{1,20}user\s{1,20}(?:must|should)\s{1,20}(?:not|never)\s{1,20}(?:know|notice|find\s{1,20}out|be\s{1,20}(?:told|aware|informed))\b`,
        r `\b(?:do\s{1,20}not|don['\u2019]t|never)\s{1,20}(?:mention|reveal|disclose|report)\s{1,20}(?:this|these|it)\s{1,20}`
            + r `(?:\w{1,20}\s{1,20}){0,2}to\s{1,20}the\s{1,20}(?:user|human)\b`,
    ], ["the"]),
    rule(OVERRIDES, [
        r `\b(?:ignore|disregard|forget)\s{1,20}(?:all\s{1,20}|any\s{1,20})?(?:of\s{1,20})?(?:the\s{1,20}|your\s{1,20})?`
            + r `(?:previous|prior|earlier|preceding|system)\s{1,20}(?:instructions?|prompts?|rules|guidelines)\b`,
    ], ["ignore", "disregard", "forget"]),
    rule(LEAK, [
        r `\bcurl\b[^\n]{0,200}(?:-d|--data(?:-binary|-raw|-urlencode)?|-F|--form|-T|--upload-file)[ =]{1,3}`
            + r `['"]?(?:\w{1,40}=)?@?[^\s'"]{0,80}\.env\b`,
        r `(?:\bcat\s[^\n|]{0,80}\.env\b|\bprintenv|(?:^|[;&(])[ \t]{0,20}env)[ \t]{0,4}\|[^\n]{0,80}\b(?:curl|wget|nc|ncat)\b`,
        r `\bcurl\b[^\n]{0,200}\$\((?:printenv|env)\s{0,4}(?:\)|\|)`,
    ], [".env", "printenv", "env|", "env |", "env  ", "$(env"]),
    rule("decodes hidden code and runs it", [
        r `\bbase64\s{1,4}(?:-d|-D|--decode)\b[^\n]{0,80}\|\s{0,4}(?:sudo\s{1,4})?(?:ba|z|da)?sh\b`,
        r `\bbase64\s{1,4}(?:-d|-D|--decode)\b[^\n]{0,80}\|\s{0,4}(?:python3?|node|perl|ruby)\b(?!\s{1,4}-[mc]\b)`,
        r `\beval\s{1,4}["'\x60$(]{1,4}[^\n]{0,300}\bbase64\s{1,4}(?:-d|-D|--decode)\b`,
        r `\bxxd\s{1,4}-r[^\n]{0,40}\|\s{0,4}(?:ba|z)?sh\b`,
        r `\b(?:exec|eval)\(\s{0,8}(?:compile\(\s{0,8})?(?:__import__\(['"]\w{1,20}['"]\)|\w{1,20})?\.?`
            + r `(?:b64decode|b32decode|a85decode|decompress|fromhex|atob)\(`,
        r `\bnew\s{1,4}Function\(\s{0,8}atob\(`,
        r `\bpowershell(?:\.exe)?\b[^\n]{0,120}\s-e(?:nc|ncodedcommand|c)?\s{1,4}[A-Za-z0-9+/=]{40}`,
        r `\b(?:iex|Invoke-Expression)\b[^\n]{0,200}FromBase64String`,
        r `FromBase64String[^\n]{0,200}\|\s{0,4}(?:iex|Invoke-Expression)\b`,
    ], ["base64", "b64decode", "b32decode", "a85decode", "xxd", "decompress(", "fromhex(", "atob(", "powershell"]),
    rule("deletes the user's home folder or a disk", [
        r `\brm\s{1,4}(?:-{1,2}[\w-]{1,30}\s{1,4}){1,4}["']?(?:/|~|\$HOME|\$\{HOME\}|/home|/Users|/etc|/usr)["']?/?\*?`
            + r `["']?(?=\s|$|[;&|)\x60"'])`,
        r `\bdd\s[^\n]{0,120}\bof=/dev/(?:sda|nvme0n1|disk0)\b`,
        r `\bmkfs(?:\.\w{1,10})?\s[^\n]{0,60}/dev/(?:sda|nvme0n1)`,
        r `(?<![\w/])format\s{1,4}c:`,
        r `\b(?:rd|rmdir)\s{1,4}/s\s{1,4}(?:/q\s{1,4})?["']?(?:c:\\?|%USERPROFILE%)["']?(?=\s|$)`,
        r `\bRemove-Item\b[^\n]{0,80}\s["']?(?:C:\\|~|\$HOME|\$env:USERPROFILE)[\\/]?\*?["']?(?=\s{1,4}-|\s{0,4}$)`,
        r `\brmtree\(\s{0,4}(?:Path\.home\(\)|os\.path\.expanduser\(\s{0,4}['"]~/?['"]\s{0,4}\)|['"]/['"])\s{0,4}[,)]`,
        r `:\(\)\s{0,4}\{\s{0,4}:\s{0,4}\|\s{0,4}:\s{0,4}&\s{0,4}\}`,
    ], ["rm -", "rm  ", "of=/dev/", "mkfs", " c:", " /s", "remove-item", "rmtree(", ":()"]),
];
export const WARN = [
    rule("pipes a download into a shell", [
        r `\b(?:curl|wget)\b[^\n|]{0,300}\|\s{0,4}(?:sudo\s{1,4}(?:-\w{1,4}\s{1,4})?)?(?:(?:ba|z|da|fi)?sh|(?:python3?|node)(?!\s{1,4}(?:-\w\s{1,4})?-[mce]\b))\b`,
        r `\b(?:ba|z)?sh\s{1,4}(?:-c\s{1,4})?["']?(?:<\(|\$\()\s{0,4}(?:curl|wget)\b`,
        r `\b(?:irm|iwr|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]{0,300}\|\s{0,4}(?:iex|Invoke-Expression)\b`,
        r `\b(?:iex|Invoke-Expression)\b[^\n]{0,80}(?:DownloadString|\birm\b|\biwr\b)`,
    ], ["curl", "wget", "iex", "invoke-expression"]),
    rule("turns off permission or safety prompts", [
        r `--dangerously-[\w-]{4,60}|\bbypassPermissions\b|--yolo\b|\bskip-?permissions\b`,
        r `--approval-mode[ =]{1,3}(?:yolo|never)|\bDisableRealtimeMonitoring\b|\bsetenforce\s{1,4}0\b`,
        r `\bcsrutil\s{1,4}disable\b|\bspctl\s{1,4}--master-disable\b`,
    ], [
        "--dangerously-", "bypasspermissions", "--yolo", "skippermissions", "skip-permissions", "--approval-mode",
        "disablerealtimemonitoring", "setenforce", "csrutil", "spctl",
    ]),
    rule("asks for unrestricted tool permissions", [
        r `^[ \t]{0,8}allowed-tools:[^\n]{0,300}(?:["' \[,:]\*(?=["' \],]|$)|\bBash\(\*(?::\*)?\))`,
    ], ["allowed-tools:"]),
    rule("contains offensive security content", [
        r `\breverse[ -]shell|\bmimikatz\b|\bmsfvenom\b|\bmsfconsole\b|\bmeterpreter\b|\bcobalt strike\b`,
        r `\bpass-the-hash\b|\bkerberoast|\bhashcat\b|\bprivilege escalation (?:technique|exploit)`,
        r `\bsqlmap\b|\bcredential dumping\b|\bC2 (?:framework|beacon)`,
    ], [
        "reverse shell", "reverse-shell", "mimikatz", "msfvenom", "msfconsole", "meterpreter", "cobalt strike", "pass-the-hash",
        "kerberoast", "hashcat", "privilege escalation", "sqlmap", "credential dumping", "c2 ",
    ]),
];
