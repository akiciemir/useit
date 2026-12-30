import { parseArgs } from "node:util";
const NAMES = "{mcp,hook,index,search,categories,status,download,enable,web}";
const TOP_USAGE = `usage: useit [-h] ${NAMES} ...\n`;
const HELP_LINE = "  -h, --help  show this help message and exit\n";
const TOP_HELP = `${TOP_USAGE}
Find and load the right skill or agent for a task.

positional arguments:
  ${NAMES}
    mcp                 run the MCP server on stdin and stdout
    hook                handle one hook event from stdin
    index               rebuild the catalog from installed, bundled and
                        downloaded items
    search              search the catalog
    categories          list the categories with their number of items
    status              show what the catalog holds
    download            download more skills from GitHub (optional)
    enable              copy one catalog item into Claude Code's own folder
    web                 open the web interface on this computer

options:
  -h, --help            show this help message and exit
`;
const plain = (name, about, run) => ({
    help: `usage: useit ${name} [-h]\n\n${about}\n\noptions:\n${HELP_LINE}`,
    options: {},
    run,
});
const COMMANDS = {
    mcp: plain("mcp", "run the MCP server on stdin and stdout", async () => {
        await (await import("../server.js")).serve();
        return 0;
    }),
    hook: plain("hook", "handle one hook event from stdin", async () => (await import("../hook/index.js")).main()),
    index: plain("index", "rebuild the catalog from installed, bundled and downloaded items", async () => (await import("./commands.js")).runIndex()),
    search: {
        help: `usage: useit search [-h] [--kind {skill,agent}] [--limit LIMIT]
                    [--category CATEGORY]
                    query [query ...]

search the catalog

positional arguments:
  query

options:
  -h, --help            show this help message and exit
  --kind {skill,agent}
  --limit LIMIT
  --category CATEGORY   a group or topic id from 'useit categories'
`,
        options: { kind: { type: "string" }, limit: { type: "string" }, category: { type: "string" } },
        positional: { name: "query", many: true },
        run: async (values, words) => (await import("./commands.js")).runSearch(values, words),
    },
    categories: {
        help: `usage: useit categories [-h] [group]

list the categories with their number of items

positional arguments:
  group       show the topics of this group

options:
${HELP_LINE}`,
        options: {},
        positional: { name: "group", many: false, optional: true },
        run: async (_, words) => (await import("./commands.js")).runCategories(words),
    },
    status: plain("status", "show what the catalog holds", async () => (await import("./commands.js")).runStatus()),
    download: {
        help: `usage: useit download [-h] [--target TARGET] [--dry-run] [--yes]

download more skills from GitHub (optional)

options:
  -h, --help       show this help message and exit
  --target TARGET  skills to have on disk, default 10000
  --dry-run        only show what would be downloaded
  --yes            do not ask
`,
        options: { target: { type: "string" }, "dry-run": { type: "boolean" }, yes: { type: "boolean" } },
        run: async (values) => (await import("./download.js")).runDownload(values),
    },
    enable: {
        help: `usage: useit enable [-h] [--yes] [--to DIR] id

copy one catalog item into Claude Code's own folder

positional arguments:
  id

options:
  -h, --help  show this help message and exit
  --yes       copy without asking, also after a safety warning
  --to DIR    default: $CLAUDE_CONFIG_DIR or ~/.claude
`,
        options: { yes: { type: "boolean" }, to: { type: "string" } },
        positional: { name: "id", many: false },
        run: async (values, words) => (await import("./enable.js")).runEnable(values, words),
    },
    web: {
        help: `usage: useit web [-h] [--port PORT] [--no-open]

open the web interface on this computer, until Ctrl+C

options:
  -h, --help   show this help message and exit
  --port PORT  default: 4870, or a free port when it is taken
  --no-open    only print the address
`,
        options: { port: { type: "string" }, "no-open": { type: "boolean" } },
        run: async (values) => (await import("./web.js")).runWeb(values),
    },
};
const quote = (text) => {
    const mark = text.includes("'") && !text.includes('"') ? '"' : "'";
    return mark + JSON.stringify(text).slice(1, -1).replaceAll('\\"', '"').replaceAll(mark, `\\${mark}`) + mark;
};
const isNegativeNumber = (arg) => /^-\d+$|^-\d*\.\d+$/.test(arg);
// argparse accepts any unambiguous prefix of a long option.
function expandOption(arg, names) {
    if (!arg.startsWith("--") || arg.length < 3)
        return arg;
    const [head = "", ...rest] = arg.split("=");
    const matches = names.filter((name) => `--${name}`.startsWith(head));
    return matches.length === 1 ? [`--${matches[0]}`, ...rest].join("=") : arg;
}
function usageError(usage, prog, message) {
    process.stderr.write(`${usage}${prog}: error: ${message}\n`);
    return 2;
}
export function parse(argv) {
    const at = argv.findIndex((arg) => !arg.startsWith("-") || isNegativeNumber(arg));
    const before = at < 0 ? argv : argv.slice(0, at);
    if (before.some((arg) => arg === "-h" || expandOption(arg, ["help"]) === "--help")) {
        process.stdout.write(TOP_HELP);
        return 0;
    }
    const top = (message) => usageError(TOP_USAGE, "useit", message);
    if (at < 0)
        return top("the following arguments are required: command");
    const name = argv[at] ?? "";
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
    if (!command) {
        const choices = Object.keys(COMMANDS).map(quote).join(", ");
        return top(`argument command: invalid choice: ${quote(name)} (choose from ${choices})`);
    }
    const usage = command.help.slice(0, command.help.indexOf("\n\n") + 1);
    const sub = (message) => usageError(usage, `useit ${name}`, message);
    const names = ["help", ...Object.keys(command.options)];
    const rest = argv.slice(at + 1);
    const end = rest.indexOf("--");
    const args = rest.map((arg, i) => (end < 0 || i < end ? expandOption(arg, names) : arg));
    const { tokens } = parseArgs({
        args,
        options: { ...command.options, help: { type: "boolean", short: "h" } },
        strict: false,
        allowPositionals: true,
        tokens: true,
    });
    const values = {};
    const words = [];
    const unknown = [...before];
    let seen = -1;
    let last = -1;
    const word = (text, index) => {
        // argparse fills a positional from one unbroken run of arguments only.
        const room = words.length === 0 || (command.positional?.many === true && index === last + 1);
        if (!command.positional || !room)
            unknown.push(text);
        else {
            words.push(text);
            last = index;
        }
    };
    for (const token of tokens) {
        if (token.kind === "option-terminator") {
            if (token.index === last + 1)
                last = token.index;
            continue;
        }
        if (token.kind === "positional") {
            word(token.value, token.index);
            continue;
        }
        const raw = args[token.index] ?? "";
        if (isNegativeNumber(raw)) {
            if (token.index !== seen)
                word(raw, token.index);
            seen = token.index;
            continue;
        }
        if (token.name === "help") {
            process.stdout.write(command.help);
            return 0;
        }
        const option = Object.hasOwn(command.options, token.name) ? command.options[token.name] : undefined;
        if (!option) {
            if (token.index !== seen)
                unknown.push(raw);
            seen = token.index;
            continue;
        }
        const flag = `--${token.name}`;
        if (option.type === "boolean") {
            if (token.value !== undefined)
                return sub(`argument ${flag}: ignored explicit argument ${quote(token.value)}`);
            values[token.name] = true;
            continue;
        }
        const value = token.value;
        if (value === undefined || (!token.inlineValue && value.length > 1 && value.startsWith("-") && !isNegativeNumber(value))) {
            return sub(`argument ${flag}: expected one argument`);
        }
        if (token.name === "kind" && value !== "skill" && value !== "agent") {
            return sub(`argument --kind: invalid choice: ${quote(value)} (choose from 'skill', 'agent')`);
        }
        if ((token.name === "limit" || token.name === "target") && !(/^\s*\+?\d+(_\d+)*\s*$/.test(value) && Number(value.replaceAll("_", "")) >= 1)) {
            return sub(`argument ${flag}: invalid _positive value: ${quote(value)}`);
        }
        if (token.name === "port" && !(/^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65_535)) {
            return sub(`argument --port: invalid port: ${quote(value)}`);
        }
        values[token.name] = value;
    }
    if (command.positional && !command.positional.optional && words.length === 0)
        return sub(`the following arguments are required: ${command.positional.name}`);
    if (unknown.length > 0)
        return top(`unrecognized arguments: ${unknown.join(" ")}`);
    return { command, values, words };
}
