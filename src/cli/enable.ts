import { confirm, fail, out, type Values } from "./io.ts";

export async function runEnable(values: Values, words: string[]): Promise<number> {
  const id = words[0] ?? "";
  const store = await import("../store/index.ts");
  const enable = await import("../enable.ts");
  try {
    const conn = store.connect();
    let found;
    try {
      found = enable.prepare(conn, id, typeof values.to === "string" ? values.to : undefined);
    } finally {
      conn.close();
    }
    const { item, target, report } = found;
    if (report.risk === "warn") {
      out(`The safety scan warns about ${id}:`);
      for (const reason of report.reasons) out(`  - ${reason}`);
      out("Claude Code can act on this by itself once the item is in its folder.");
      if (!values.yes && !(await confirm("Copy it anyway? [y/N] "))) return fail("nothing was copied");
    } else {
      out("Safety scan: no findings.");
    }
    // A listener defers Ctrl+C until the synchronous copy is complete.
    const hold = () => {};
    process.on("SIGINT", hold);
    try {
      enable.copy(found);
    } finally {
      process.off("SIGINT", hold);
    }
    out(`Copied to ${target}\nLicense: ${item.license || "unknown"}. Source: ${item.repo}`);
    return 0;
  } catch (error) {
    if (error instanceof enable.EnableError) return fail(error.message);
    throw error;
  }
}
