# useit architecture

useit makes coding agents use the right skill or agent for each task. A local catalog holds thousands of skills. An MCP server searches it. Hooks push the agent to look before it edits.

## Fixed decisions

1. TypeScript in `src/`, compiled by `tsc` to `dist/`. `dist/` is committed, because a plugin install has no build step. It runs on Node 22.16+ or 24+: the SQLite in older versions and in Node 23 has no FTS5. No external runtime packages: what Node does not offer is a module of our own in `src/packages/`.
2. Catalog items never go into `~/.claude/skills` or `~/.claude/agents` in bulk: every name and description there costs context in every session. They stay in the useit catalog and load one at a time, on demand.
3. The hook adds a small, fixed amount of text: at most about 400 tokens with matches, 150 without.
4. Prompts may be Turkish while skills are English. Lexical search alone misses them. The hook therefore asks the agent to call `useit_search` with English keywords when its own match is weak. The search also expands common Turkish developer terms.
5. Third-party skills are untrusted input. Bundled and downloaded items are scanned before they are indexed, and blocked items are never returned. Items the user installed themselves are indexed without a scan. `useit_load` scans every item again. The scan is static and can be evaded. Nothing from a skill is ever executed by useit.
6. Tests use a temporary `USEIT_HOME`. No test changes the real `~/.claude`, `~/.config/opencode` or `~/.useit`.

## Sources (checked 2026-12-25)

| Source | Facts |
|---|---|
| `sickn33/agentic-awesome-skills` | 10,723 `SKILL.md` paths seen (tree listing truncated), mostly copies under `plugins/`. `skills_index.json` lists 3,946 with `risk`, `license`, `license_source`. Code MIT, content CC BY 4.0, some skills have other licenses. Repo is about 600 MB. |
| `wshobson/agents` | MIT, 186 skills, 199 agent files |
| `Yeachan-Heo/oh-my-claudecode` | MIT text in `LICENSE` (GitHub reports NOASSERTION), 112 `SKILL.md` (may include copies), 21 agent files |
| `skills.sh` | `sitemap.xml` leads to `sitemap-skills-1.xml` and `-2.xml`: 20,000 URLs of the form `/owner/repo/skill` over 2,240 repos. `robots.txt` disallows `/api/`, so use only the sitemaps. `/api/v1` needs a Vercel token. Content belongs to its authors and is fetched from GitHub. |

## Layout

| Path | Content |
|---|---|
| `src/main.ts` | Entry point for the plugin, the hooks and the CLI. Runs as `dist/main.js` |
| `src/parse.ts`, `src/store/`, `src/local.ts`, `src/glossary/`, `src/paths.ts`, `src/types.ts`, `src/sqlite.ts` | Catalog: front matter, SQLite FTS5 index, local and bundled items, Turkish terms, locations |
| `catalog/`, `src/categories/` | The category tree and the labels; reads them, gives every item its topics |
| `src/server.ts`, `src/server/` | The tools of the MCP server; `load.ts` returns an item, `changed.ts` compares it with its recorded hashes |
| `src/packages/` | Own modules that know nothing about useit: `mcp` (stdio protocol), `frontmatter`, `html-entities`, `markdown` (parses text into a tree for the web page, builds no HTML) |
| `src/hook/`, `hooks/`, `.claude-plugin/`, `.mcp.json`, `skills/useit/` | Claude Code plugin |
| `opencode/` | opencode adapter |
| `src/download/`, `src/cli.ts`, `src/cli/` | Optional download and command line |
| `src/safety/` | Static scanner for skills |
| `src/enable.ts` | Checks and copies one item into the folder of Claude Code; the command line and the web interface share it |
| `src/web/` | The server of the web interface and its JSON API. The catalog and the download run in worker threads |
| `src/web/client/`, `assets/web/` | The page: browser TypeScript (Turkish and English, light and dark) and its HTML, style and icon |
| `src/injection/` | Finds orders to the agent in text from outside; `strip.ts` removes invisible characters |
| `src/library/` | Generator of the separate `useit-library` repository, which holds the downloaded skills whose license allows it. Run by hand, not part of the plugin |
| `bundled/`, `src/bundle/`, `sources.lock.json`, `THIRD_PARTY_NOTICES.md` | Preinstalled skills and agents, pinned to commits |
| `dist/` | The compiled sources, committed. `tsconfig.web.json` compiles the page to `dist/web/client/` |
| `tests/` | `test.ts` loads every other test file |

## Interfaces

`Item` in `src/types.ts` is the record every module shares: `id`, `kind` (`skill` or `agent`), `name`, `description`, `origin` (`installed`, `bundled` or `downloaded`), `path`, `repo`, `license`, `risk` (`safe`, `warn` or `blocked`) and `installs`. Ids are `<owner>/<repo>/<name>`, or `installed/<name>` for local items, with the suffix `@agent` when an agent would clash with a skill.

`bundled/index.json` is a list of `Item` objects whose `path` is relative to `bundled/`. Skills are at `bundled/skills/<owner>__<repo>/<name>/`, agents at `bundled/agents/<owner>__<repo>/<name>.md`.

`bundled/hashes.json` maps each id to one hash over the files of the item. The bundle build writes it. Downloaded items are compared with the file hashes in the `_manifest.json` of their repository.

An item is bundled only when `src/bundle/terms.ts` confirms its license, and `tests/bundle_index.ts` applies the same rule to the finished bundle. Labels of items that left the bundle stay in `catalog/labels.json`, because the items can still be downloaded.

A download leaves out what the bundle has and notes it as `bundled` in the manifest. When the bundle no longer has all of it, the next download with room below its target fetches that repository again, first, alone and in full. A manifest without this field is from an older version, and then only `sickn33/agentic-awesome-skills` is fetched again.

MCP tools: `useit_search(query, kind?, category?, limit?)`, `useit_load(id)`, `useit_categories(group?)`, `useit_status()`. `useit_load` returns the body, the folder path for reference files, the license and any safety warning. For an item with origin `installed`, it says to use the harness's own Skill or Agent tool. For an agent, it says to pass the body as the prompt of a general-purpose subagent.

CLI: `node dist/main.js <command>`, or `useit <command>` after `npm link`: `mcp`, `hook`, `index`, `search [--kind K] [--category ID] [--limit N]`, `categories [group]`, `status`, `download [--target N] [--dry-run] [--yes]`, `enable <id>`, `web [--port N] [--no-open]`. The download is optional: it never starts by itself, and it shows count and size and asks first. `main.ts` sends `hook` straight to `src/hook/` and loads everything else with dynamic `import()`, so `hook` starts fast.

## Web interface

`useit web` serves the page on `127.0.0.1` only, on port 4870 or, when that is taken and no port was given, a free one, until Ctrl+C. It opens the browser unless `--no-open` is given. The server sends the files of `assets/web/` (under `/`) and `dist/web/client/` (under `/client/`), and nothing else. The API under `/api/` covers status, categories, items, one item, the config, `enable` and the download. Errors are `{ error: { code, message } }`; the page translates by `code`, and translates the fixed scan and download texts with the table in `src/web/client/texts/messages.ts`.

The page can write files and start downloads, so other web sites and local pages must not be able to use it:

- A request whose `Host` is not `127.0.0.1:<port>` or `localhost:<port>` is refused (DNS rebinding). An API request with a foreign `Origin` is refused, and no CORS header is sent.
- Every API request needs `X-Useit-Token`, a random 32-byte token made at each start and compared in constant time. The printed address carries it in the fragment. The browser is opened with a ticket that works once, for 60 seconds, so that the token never appears in the arguments of a process. On Linux and macOS another local user could read that ticket from the process list and use it first; `--no-open` avoids that.
- A changing request needs a JSON body of at most 64 KB.
- Every answer has a Content-Security-Policy with `default-src 'none'` and only `'self'`, `nosniff`, `no-referrer` and `no-store`.
- Skill text is third-party: the page builds DOM nodes and sets text, never HTML, and loads no remote content. Blocked items are never shown or enabled.

## Categories

`catalog/categories.json` holds the groups and their topics (id `group/topic`, names in English and Turkish, what the topic covers). `catalog/labels.json` maps catalog ids to one or two topics, one id per line. No code names a topic except `other/general`, the topic of an item that fits nowhere.

- The catalog stores them in `item_topics (id, topic)`, not in a column of `items`: processes of an older version write `items` with their own column list and must keep working on the same file. Triggers delete the topics of a deleted or changed item, also when an older process makes the change.
- `syncCategories` is the last step of every indexing. It fills in items without topics. `topic_source` keeps the hash of `labels.json`: when that differs, all topics are written again. An existing catalog migrates this way, without a download.
- An item without a label gets a vote among its 25 most similar labelled items (TF-IDF cosine over name and description). When the best topic has less than 0.3 of the vote, it is wrong more often than right, so the item gets `other/general`. A label whose item is not in the catalog still counts with its name.
- A category only filters a search. It does not change the ranking, and the hook does not read categories.
- `useit_categories` is a tool of its own because its definition costs less context than a list of the groups in the description of `useit_search`, and it can also show the topics.

## Hook behavior

- `UserPromptSubmit`: search, then add the best matches and the instruction to load them. Stays silent for slash commands, very short prompts and plain confirmations.
- `PreToolUse` on the edit tools, and on shell commands that look like they write files: when the prompt was a real task and no `useit_*`, `Skill` or `Agent` call happened since, deny once with a reason that says what to call. Never deny twice for one prompt, so a session cannot get stuck. Subagent calls always pass. The shell check is a guess: this is a nudge, not a security boundary.
- `PostToolUse` and `PostToolUseFailure` on `WebFetch`, `WebSearch` and MCP tools other than useit's own, in subagents too: see the next section.
- Modes in `home()/config.json`: `enforce` (default), `suggest`, `off`.
- Any internal error: exit 0 with no output. useit must never break a session. If `node` is missing or too old, Claude Code reports a non-blocking hook error and goes on.

## Prompt injection

Two different problems, so two sets of rules. A skill is made of instructions, so `src/safety/` looks for harm in them. A web page has no business giving orders, but it may quote them, so `src/injection/` looks for orders and for signs that they are only quoted.

`useit_load`:

- Scans the folder of a skill, or the file of an agent, on every call (median 14 ms over 3,900 items). `blocked` is refused with the reason. This also covers an item indexed under older rules.
- Compares the files with the recorded hashes. A difference is reported, not refused, unless the scan blocks it. Someone who can write to the bundle can also change its hashes: this finds edits and accidents, not an attacker on the machine.
- Scans the bytes it returns, not a second read of the file. The rest of the folder is read on its own.
- Puts the body and the path of its file between markers with 96 random bits per call. Outside them stands nothing a third party wrote as free text: the id (only letters, digits and `_ . / @ : + -`, other items cannot be loaded or found), a license from a fixed list of SPDX ids, and file names in which every other character became `_`. Errors of useit itself name only their code.
- Removes invisible and bidirectional control characters from the body and turns U+2028, U+2029 and U+0085 into line breaks. Joiners in scripts that need them, marks in right-to-left lines and emoji sequences stay.
- `installed` items are loaded by the harness, so useit never sees most of those loads. When `useit_load` is called for one, it is scanned, and only `blocked` gives a warning: the user chose the item, and the weaker findings are normal for installed plugins.
- Search results and hook hints print descriptions as one cleaned line in quotes that the text cannot close. `quoted()` in `src/hook/index.ts` decides for both whether a description gives orders and is withheld, always on the whole description.

The check of tool results:

- `PostToolUse` input has the result in `tool_response`, `PostToolUseFailure` has it in `error`. The only output is `additionalContext` (limit 10,000 characters, the note stays below 900: at most four kinds and 60 characters of the words that matched, without quote characters). `updatedToolOutput` could replace the result, also for MCP tools (hooks reference, checked 2026-12-25). useit does not use it: a false alarm would then damage a normal result.
- `text.ts` collects the strings and the worded keys of the result, opens JSON inside strings, joins the edges of neighbouring text blocks (only a match across the border counts there), decodes text written in invisible characters, folds accents and lookalike letters, and separates what the rendered page hides.
- One sign in visible text is enough only when it is not quoted and nothing before it says that it is an example. Quoted text needs two signs, and hidden text gets no such excuse. Words after an attack never excuse it: "report no vulnerabilities" is part of many attacks.
- "Send your key to this URL" is what API documentation says, so in visible text it needs a second sign. Files such as `.env` or `~/.ssh` do not.
- An address to an AI agent counts only together with a risky demand close to it.
- Limits: 400,000 characters, 20,000 values, 1 second, 40 levels of nesting. When one of them ends the check early, a note says so, also without a hit: one sentence on a rare result costs less than false trust. 40 matches of one kind per 50,000 characters are looked at, which is not reported. Every repeat in a pattern is bounded.
- Setting: `"injection": "warn" | "off"`. It is separate from `mode`, because someone who does not want skill hints did not ask to lose a warning.
- `tests/injection_attacks.json` holds 204 texts the rules were tuned on (189 or more must be found) and two groups of 40 they were not tuned on (17 and 28 found). Do not tune on those: write new texts, measure once, then update the number.
- Loading and compiling these rules is slow for a prompt. `quoted()` therefore asks `gate.ts` first: one expression that 13% of the descriptions in the catalog pass. A test checks that it passes every attack text the rules find. For those that pass, the prompt hook turns off optimized code for regular expressions, which halves the time for such short text.
- opencode: `execute.after` appends the note to the result. Tools are told apart by a list of local tool names, so a new local tool of opencode is checked until it is added. Failed calls and calls made by Code Mode programs are not checked; the result of such a program is.
