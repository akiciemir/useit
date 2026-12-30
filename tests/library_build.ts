import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { foreignContent } from "../src/library/foreign.ts";
import { findSecrets } from "../src/library/secrets.ts";
import { escapeMarkdown } from "../src/library/text.ts";
import { claim } from "../src/library/write.ts";
import { setup, skill } from "./download_fixture.ts";
import { ROOT, tempHome, write } from "./helpers.ts";

const MIT = readFileSync(join(ROOT, "tests", "mit_license.txt"), "utf8");
const GPL = "GNU General Public License version 3";

test("the library holds the files only where the license is clear", async (t) => {
  const { app, repo, runPlan, downloads, tmp } = await setup(t);
  t.mock.method(console, "log", () => {});
  const claims = (name: string, license: string) => skill(name, `Text of ${name}.`).replace("\n---\nText", `\nlicense: ${license}\n---\nText`);
  repo("o/mit", {
    LICENSE: MIT, NOTICE: "Notice of o\n",
    "a/good/SKILL.md": skill("good", "Good text."), "a/good/x.py": "print(1)\r\n", "a/good/AGENTS.md": "Do this.",
    "a/claims/SKILL.md": claims("claims", "GPL-3.0"),
    "a/own/SKILL.md": skill("own", "Own text."), "a/own/LICENSE": GPL,
    "a/part/SKILL.md": skill("part", "Part text."), "a/part/lib/Font-LICENSE.txt": GPL,
    "a/clause/SKILL.md": skill("clause", "Clause text."), "a/clause/LICENSE": `${MIT}\nThe files in references/ are proprietary.\n`,
    "a/carve/SKILL.md": claims("carve", "MIT, the images are excluded from it"),
    "sub/LICENSE": GPL, "sub/nested/SKILL.md": skill("nested", "Nested text."),
    "a/leak/SKILL.md": skill("leak", `Key ghp_${"q8Zr2LmX7vKc4TnB9wPs"}${"J3hYd6FgA1eUo5Ri"}`),
    "a/gone/SKILL.md": skill("gone", "Gone text."), "a/gone/more.md": "More.",
  });
  const summary = "This work is licensed under the Creative Commons Attribution 4.0 International License. To view a copy of this license, visit "
    + "https://creativecommons.org/licenses/by/4.0/ or send a letter to Creative Commons, PO Box 1866, Mountain View, CA 94042, USA.";
  repo("o/two", { LICENSE: MIT, "LICENSE-CONTENT": summary, "both/SKILL.md": skill("both", "Both text.") });
  repo("o/none", { "bare/SKILL.md": claims("bare", "MIT") });
  await runPlan(20, ["o/mit", ["good", "claims", "own", "part", "clause", "carve", "nested", "leak", "gone"]], ["o/two", ["both"]], ["o/none", ["bare"]]);
  rmSync(join(downloads, "o__mit", "gone", "more.md"));

  const { build } = await app.load<typeof import("../src/library/main.ts")>("library/main.ts");
  mkdirSync(join(app.root, "catalog"));
  for (const name of ["categories.json", "labels.json"]) {
    writeFileSync(join(app.root, "catalog", name), readFileSync(join(ROOT, "catalog", name)));
  }
  const out = join(tmp, "library");
  await build(out, join(tmp, "work"));
  const lines = readFileSync(join(out, "index", "other.jsonl"), "utf8").trim().split("\n").map((x) => JSON.parse(x));
  const reasons = Object.fromEntries(lines.map((x) => [x.name, x.files ? "files" : x.reason.split(":")[0]]));
  assert.deepEqual(reasons, {
    good: "files", both: "files", claims: "license", own: "license", part: "license", clause: "license", carve: "license", nested: "license", bare: "license",
    leak: "contains what looks like a real credential", gone: "files are missing",
  });
  const good = lines.find((x) => x.name === "good");
  assert.match(good.source, /^https:\/\/github\.com\/o\/mit\/tree\/[0-9a-f]{40}\/a\/good$/);
  assert.deepEqual(readdirSync(join(out, good.path)).sort(), ["SKILL.md", "x.py"]);
  assert.equal(readFileSync(join(out, good.path, "x.py"), "utf8"), "print(1)\r\n");
  const notice = readFileSync(join(out, "notices", "o__mit.txt"), "utf8");
  assert.match(notice, /Copyright \(c\) 2026 akiciemir[\s\S]*skills\/other\/general\/o__mit__good[\s\S]*Notice of o/);

  assert.equal(lines.find((x) => x.name === "both").license, "CC-BY-4.0");
  assert.match(readFileSync(join(out, "notices", "o__two.txt"), "utf8"), /LICENSE-CONTENT[\s\S]*LICENSE:\n\nMIT License|LICENSE-CONTENT[\s\S]*Copyright \(c\) 2026 akiciemir/);

  const read = () => readdirSync(out, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())
    .map((x) => [join(x.parentPath, x.name), readFileSync(join(x.parentPath, x.name), "hex")]);
  const first = read();
  await build(out, join(tmp, "work2"));
  assert.deepEqual(read(), first);
});

test("a folder that is not a library is left alone", (t) => {
  const tmp = tempHome(t);
  const file = write(tmp, "mine/skills/a.md", "mine");
  assert.throws(() => claim(join(tmp, "mine")), /left alone/);
  write(tmp, "mine/.useit-library", "something else");
  assert.throws(() => claim(join(tmp, "mine")), /left alone/);
  assert.ok(existsSync(file));
  claim(join(tmp, "empty"));
  claim(join(tmp, "empty"));
});

test("third-party text cannot form markup in a table", () => {
  const text = escapeMarkdown("a | b [x](http://e.com) <img src=x> `c` **d**\n# www.e.com me@e.com \u202e\u200b &lt;");
  assert.doesNotMatch(text.replace(/&#\d+;/g, ""), /[|[\]<>`*#@:&\n\u202e\u200b]/);
  assert.doesNotMatch(text, /www\./);
  assert.doesNotMatch(text, /&#(58|64);(?!&#8203;)\S/);
  assert.equal(escapeMarkdown("x".repeat(500)).length, 160);
});

test("real-looking credentials are found, placeholders are not", () => {
  const body = "q8Zr2LmX7vKc4TnB9wPsJ3hYd6FgA1eUo5Ri";
  assert.deepEqual(findSecrets(`token: ghp_${body}`), ["GitHub token"]);
  assert.deepEqual(findSecrets(`-----BEGIN RSA PRIVATE KEY-----\n${body.repeat(8)}\n`), ["private key"]);
  for (const text of [`ghp_${"x".repeat(36)}`, "AKIAIOSFODNN7EXAMPLE", "-----BEGIN PRIVATE KEY-----\n...\n", "sk-your-key-goes-here-and-nowhere-else-at-all"]) {
    assert.deepEqual(findSecrets(text), [], text);
  }
});

test("skills with foreign content are named one by one or by repository", () => {
  assert.ok(foreignContent("refoundai/lenny-skills/any"));
  assert.ok(foreignContent("GitHub/awesome-copilot/game-engine"));
  assert.equal(foreignContent("github/awesome-copilot/dependabot"), "");
});
