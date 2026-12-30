// Shell commands that write files are recognized by simple patterns. That is a nudge and easy to bypass, not a security
// boundary: a wrong guess costs one repeated call.

const MAX_COMMAND = 10_000;

// \s, \w and \b as Python defines them. JavaScript's \w and \b are ASCII, its \s misses \x1c-\x1f and \x85 and adds \ufeff.
// Its ^, $ and dot also treat \r, \u2028 and \u2029 as line ends, so the patterns name \n instead.
export const SPACE = "[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
export const WORD = "[\\p{L}\\p{N}_]";
const NOT_SPACE = SPACE.replace("[", "[^");
const START = `(?:(?<![^\\n])|[;|&({]|(?<!${WORD})(?:do|then|else|sudo|xargs)${SPACE})[ \\t]*`;

// The lookahead with \2 keeps the word from being split again, which would make a long one slow.
const HEREDOC = new RegExp(
  `<<-?[ \\t]*(['"]?)(?=([A-Za-z_]${WORD}*))\\2\\1([^\\n]*)\\n[^]*?(?:(?<![^\\n])[ \\t]*\\2[ \\t]*(?![^\\n])|$)`,
  "gu",
);
const QUOTED = {
  Bash: /'[^']*'|"(?:\\[^]|[^"\\])*"/gu,
  PowerShell: /@(['"])\r?\n[^]*?\n\1@|'[^']*'|"(?:`[^]|[^"`])*"/gu,
};
// SHELL_WRITE and INLINE_CODE expect text from lower().
const SHELL_WRITE = new RegExp(
  `(?<![-=<>])>>?\\|?${SPACE}*(?!${SPACE}|[>=(]|&[\\p{Nd}\\-]|/dev/|/tmp/|\\$null(?!${WORD})|nul(?!${WORD}))[^\\n]` +
    "|::(?:writeall|appendall|copy|move|delete)" +
    `|${START}(?:` +
    "(?:cp|mv|rm|touch|truncate|patch|copy|move|del|erase|ren|ni|cpi|mi|ri|rni|sc|ac" +
    `|(?:set|add|clear)-content|out-file|tee-object|(?:new|copy|move|remove|rename)-item)${SPACE}` +
    `|tee${SPACE}+(?:-${WORD}+${SPACE}+)*(?!-|/dev/|/tmp/)${NOT_SPACE}` +
    `|(?:sed|perl)(?!${WORD})[^|;&\\n]*${SPACE}-(?:[a-z0-9]*i|-in-place)` +
    `|git${SPACE}+(?:-c${SPACE}+${NOT_SPACE}+${SPACE}+)?apply(?!${WORD})(?![^|;&\\n]*--(?:check|stat|numstat|summary)))`,
  "u",
);
const INLINE_CODE = new RegExp(
  `${START}(?:python[\\p{Nd}.]*|py|node)(?:\\.exe)?${SPACE}(?:[^|;&\\n]*${SPACE})?(?:-c|-e|-|<<)(?=${SPACE}|$)`,
  "u",
);
const CODE_WRITE = new RegExp(
  `(?:open\\((?:[^()\\n]|\\([^()\\n]*\\))*,${SPACE}*|\\.open\\()(?:mode${SPACE}*=${SPACE}*)?` +
    `\\\\?['"][rbt]*[wax+][bt+]*\\\\?['"]` +
    "|\\.write_(?:text|bytes)\\(|(?:write|append|copy)File|createWriteStream|shutil\\.(?:copy|move|rmtree)" +
    "|os\\.(?:remove|unlink|rename|replace)\\(|\\.(?:unlink|rm|rename)(?:Sync)?\\(",
  "u",
);

export function writesFiles(tool: string, command: string): boolean {
  const text = cut(command, MAX_COMMAND);
  const quoted = tool === "PowerShell" ? QUOTED.PowerShell : QUOTED.Bash;
  const outer = lower(text.replace(HEREDOC, " << $3").replace(quoted, "Q"));
  return SHELL_WRITE.test(outer) || (INLINE_CODE.test(outer) && CODE_WRITE.test(text));
}

/** The first `limit` code points, so a surrogate pair is never cut in half. */
export function cut(text: string, limit: number): string {
  return text.length <= limit ? text : Array.from(text.slice(0, 2 * limit)).slice(0, limit).join("");
}

// Python's re.I also takes ı, İ and ſ for i and s. The i flag of JavaScript does not.
function lower(text: string): string {
  return text.replace(/[ıİ]/g, "i").replaceAll("ſ", "s").toLowerCase();
}
