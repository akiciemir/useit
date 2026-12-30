import { parse } from "./cli/args.ts";
import { err, Interrupted } from "./cli/io.ts";

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  // The hook runs on every prompt, so it skips the parser below.
  if (argv.length === 1 && argv[0] === "hook") return (await import("./hook/index.ts")).main();
  const parsed = parse(argv);
  if (typeof parsed === "number") return parsed;
  try {
    return await parsed.command.run(parsed.values, parsed.words);
  } catch (error) {
    if (!(error instanceof Interrupted)) throw error;
    err("Stopped.");
    return 130;
  }
}
