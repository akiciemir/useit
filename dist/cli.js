import { parse } from "./cli/args.js";
import { err, Interrupted } from "./cli/io.js";
export async function main(argv = process.argv.slice(2)) {
    // The hook runs on every prompt, so it skips the parser below.
    if (argv.length === 1 && argv[0] === "hook")
        return (await import("./hook/index.js")).main();
    const parsed = parse(argv);
    if (typeof parsed === "number")
        return parsed;
    try {
        return await parsed.command.run(parsed.values, parsed.words);
    }
    catch (error) {
        if (!(error instanceof Interrupted))
            throw error;
        err("Stopped.");
        return 130;
    }
}
