import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { classify, copyrightLines } from "../src/bundle/licenses.ts";
import { AAS, type AasEntry } from "../src/bundle/lock.ts";
import { Skip } from "../src/bundle/selection.ts";
import { aasTerms, folderTerms, limited, type Terms } from "../src/bundle/terms.ts";
import { ROOT } from "./helpers.ts";

const MIT = readFileSync(join(ROOT, "tests", "mit_license.txt"), "utf8").replace("# ", "");
const APACHE = "Licensed under the Apache License, Version 2.0 (the \"License\");\nyou may not use this file except in compliance with the License.\n"
  + "You may obtain a copy of the License at\n\n    http://www.apache.org/licenses/LICENSE-2.0\n\nUnless required by applicable law or agreed to in writing, software\n"
  + "distributed under the License is distributed on an \"AS IS\" BASIS,\nWITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.\n"
  + "See the License for the specific language governing permissions and\nlimitations under the License.\n";

test("a standard license is recognised in its usual forms", () => {
  assert.equal(classify(MIT), "MIT");
  assert.equal(classify(MIT.replaceAll("\n", "\r\n").replace("MIT License", "\ufeffThe MIT License (MIT)")), "MIT");
  assert.equal(classify(MIT.replace(/Copyright.*/, "Copyright GitHub, Inc.")), "MIT");
  assert.equal(classify(MIT.replace(/Copyright.*/, "Copyright (c) 2024 A. All rights reserved.\nCopyright (c) 2025 B")), "MIT");
  assert.equal(classify(APACHE), "Apache-2.0");
});

test("an added clause means that the license is not confirmed", () => {
  const clauses = [
    "NOTE: This license applies to the repository structure and skill files. Apple Human Interface Guidelines content in references/ directories is Apple's intellectual property.",
    "You may not redistribute the skills.",
    "The files in skills/ are proprietary.",
    "The skills are licensed under PolyForm Shield 1.0.0.",
    "Bu lisans skill dosyalarını kapsamaz.",
    "本许可证不包括技能文件。",
  ];
  for (const clause of clauses) {
    assert.equal(classify(`${MIT}\n${clause}\n`), "", clause);
    assert.equal(classify(`${clause}\n\n${MIT}`), "", clause);
    assert.equal(classify(`${APACHE}\n${clause}\n`), "", clause);
    assert.equal(classify(MIT.replace(/(Copyright.*)/, `$1. ${clause}`)), "", `copyright line: ${clause}`);
    assert.equal(classify(MIT.replace("The above copyright", `${clause}\n\nThe above copyright`)), "", `inside: ${clause}`);
  }
  assert.equal(classify(`${MIT}\n${APACHE}`), "", "two licenses");
  assert.equal(classify(MIT.replace("without restriction", "with restriction")), "");
});

test("metadata can only narrow a license", () => {
  assert.ok(limited({ license: "MIT (Apple content excluded from MIT)" }));
  for (const text of ["Code and third-party material have separate terms.", "Applies to the text only.", "Fonts are not covered."]) {
    assert.ok(limited({ license: "MIT", license_attribution: text }), text);
  }
  assert.ok(!limited({ license: "MIT", license_attribution: "Adapted from a/b (skills/x/SKILL.md). See LICENSE." }));
  assert.ok(!limited({ license: "MIT", license_attribution: "Adapted from a/skills (skills/code-review/SKILL.md)." }));
  const given = { license: "MIT", terms: ["LICENSE", MIT, ""] as Terms };
  const files = new Map([["LICENSE", Buffer.from(MIT)]]);
  assert.equal(folderTerms("a", files, { license: "Complete terms in LICENSE.txt" }, given).license, "MIT");
  for (const license of ["LicenseRef-Other", "GPLv3 license", "MIT except the images"]) {
    assert.throws(() => folderTerms("a", files, { license }, given), Skip, license);
  }
});

test("the license of the collection covers only its own work", () => {
  const url = `https://github.com/${AAS}/blob/main/LICENSE`;
  const texts = new Map([[`${AAS}/main/LICENSE`, ["LICENSE", MIT, ""] as Terms]]);
  const entry = (source: unknown) => ({ id: "x", path: "skills/x", license: "MIT", license_source: url, source }) as unknown as AasEntry;
  assert.equal(aasTerms(entry("self"), texts)?.license, "MIT");
  for (const source of ["https://github.com/other/repo", "https://example.com", "other/repo (MIT)"]) assert.equal(aasTerms(entry(source), texts), undefined, source);
});

test("copyright lines without a year count, wrapped license lines do not", () => {
  assert.deepEqual(copyrightLines("Copyright GitHub, Inc.\nCopyright 2025 A\nCOPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM\ncopyright notice that is included\nCopyright [yyyy] [name]"),
    ["Copyright GitHub, Inc.", "Copyright 2025 A"]);
});
