import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import { defer, ROOT } from "./helpers.ts";

const windows = process.platform === "win32";
const shells = windows
  ? ["powershell", "pwsh"].filter((name) => spawnSync(name, ["-NoProfile", "-Command", "1"]).status === 0)
  : [];

// Stands in for Claude Code: keeps the marketplace and the plugin in a JSON file.
const FAKE_CLAUDE = `
const fs = require("fs");
const file = process.env.FAKE_STATE;
const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const [, verb, ...rest] = process.argv.slice(2);
if (rest.includes("--json") && verb === "list") console.log(JSON.stringify(state.plugin ? [state.plugin] : []));
else if (verb === "marketplace" && rest[0] === "list") console.log(JSON.stringify(state.market ? [state.market] : []));
else if (verb === "marketplace" && rest[0] === "add") {
  if (rest[1] === "akiciemir/useit") { console.error("repository not found"); process.exit(1); }
  state.market = { name: "useit", installLocation: rest[1] };
} else if (verb === "marketplace") delete state.market;
else if (verb === "install") state.plugin = { id: "useit@useit", scope: "user", enabled: true };
else if (verb === "uninstall") delete state.plugin;
fs.writeFileSync(file, JSON.stringify(state));
`;

function sandbox(t: TestContext, shell: string) {
  // The last letter is in no code page of a Western or Turkish Windows. The scripts print long names, and TEMP can be a short one.
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "useit ş İğ 日 ")));
  const key = `Software\\useit-test\\${process.pid}-${Math.random().toString(36).slice(2)}`;
  defer(t, () => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  defer(t, () => void spawnSync("reg", ["delete", `HKCU\\${key}`, "/f"]));

  const at = (...parts: string[]) => join(root, ...parts);
  const source = at("kaynak klasörü");
  const write = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  // Not cpSync: in Node 22 on Windows it loses a folder whose path has letters outside ASCII.
  for (const name of [".claude-plugin/marketplace.json", "install.ps1", "uninstall.ps1"]) {
    write(join(source, name), readFileSync(join(ROOT, name), "utf8"));
  }
  write(join(source, "dist", "main.js"), 'console.log("ran " + process.argv.slice(2).join(","));\n');
  write(at("fake", "claude.js"), FAKE_CLAUDE);
  write(at("fake", "claude.cmd"), `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);

  const system = process.env["SystemRoot"] ?? "C:\\Windows";
  const base = [join(system, "System32"), join(system, "System32", "WindowsPowerShell", "v1.0")];
  if (shell === "pwsh") {
    base.push(dirname(execFileSync("where", ["pwsh"], { encoding: "utf8" }).split(/\r?\n/)[0]!));
  }
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() !== "PATH" && name !== "PSModulePath") env[name] = value;
  }
  // Set in the sessions of Claude Code, where it would hide a search in the current folder.
  delete env["NoDefaultCurrentDirectoryInExePath"];
  Object.assign(env, {
    USERPROFILE: at("profile"), APPDATA: at("roaming"), LOCALAPPDATA: at("local app"),
    CLAUDE_CONFIG_DIR: at("claude"), USEIT_HOME: at("veri ğ"), FAKE_STATE: at("state.json"),
  });
  const path = [at("fake"), dirname(process.execPath), ...base];

  const run = (script: string, args: string[] = [], input = "n\n", paths = path, cwd = root) => {
    const result = spawnSync(
      shell,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(source, script), "-PathKey", key, ...args],
      { env: { ...env, PATH: paths.join(delimiter) }, cwd, input, encoding: "utf8", timeout: 60_000 },
    );
    return { code: result.status, text: `${result.stdout}${result.stderr}` };
  };
  // reg.exe prints in the console code page, which loses letters.
  const userPath = () => {
    const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${key}'); ` +
      "if($k){$k.GetValueKind('Path'); $k.GetValue('Path','','DoNotExpandEnvironmentNames')}";
    const found = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).stdout;
    return found.split(/\r?\n/).filter(Boolean);
  };
  const setPath = (value: string) =>
    execFileSync("reg", ["add", `HKCU\\${key}`, "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", value, "/f"]);
  /** A folder with programs that must not run. */
  const trap = () => {
    for (const name of ["node", "claude", "git"]) write(at("trap", `${name}.cmd`), `@echo ran > "${at("trapped")}"\r\n@echo TRAP\r\n`);
    return at("trap");
  };
  return { trap, at, write, run, userPath, setPath, path, base, source, env };
}

for (const shell of shells) {
  test(`${shell}: install twice, run the command, uninstall keeping and removing data`, (t) => {
    const s = sandbox(t, shell);
    const old = `%USERPROFILE%\\x;C:\\${"a".repeat(1500)}`;
    s.setPath(old);
    const bin = s.at("local app", "useit", "bin");

    const dry = s.run("install.ps1", ["-WhatIf", "-Shortcut"]);
    assert.equal(dry.code, 0, dry.text);
    assert.ok(!existsSync(bin) && !existsSync(s.at("state.json")), dry.text);

    for (const round of [1, 2]) {
      const done = s.run("install.ps1", ["-Shortcut"]);
      assert.equal(done.code, 0, `round ${round}: ${done.text}`);
    }
    assert.deepEqual(s.userPath(), ["ExpandString", `${old};${bin}`]);
    const link = s.at("roaming", "Microsoft", "Windows", "Start Menu", "Programs", "useit web.lnk");
    assert.ok(readFileSync(link).includes(Buffer.from(`"${join(bin, "useit.mjs")}" web`, "utf16le")));
    const ran = spawnSync("cmd", ["/d", "/c", join(bin, "useit.cmd"), "web", "x"], {
      cwd: s.trap(), env: { ...s.env, PATH: s.path.join(delimiter) }, encoding: "utf8",
    });
    assert.equal(ran.stdout.trim(), "ran web,x", ran.stderr);

    s.write(s.at("veri ğ", "catalog.db"), "x");
    s.write(s.at("veri ğ", "config.json"), "{}");
    s.write(s.at("veri ğ", "skills", "a__b", "_manifest.json"), "{}");
    s.write(s.at("veri ğ", "skills", "mine", "SKILL.md"), "x");
    s.write(s.at("veri ğ", "notes.txt"), "x");

    const kept = s.run("uninstall.ps1");
    assert.equal(kept.code, 0, kept.text);
    assert.match(kept.text, /Data kept in/);
    assert.ok(existsSync(s.at("veri ğ", "catalog.db")) && !existsSync(link) && !existsSync(s.at("local app", "useit")));
    assert.deepEqual(s.userPath(), ["ExpandString", old]);
    assert.equal(readFileSync(s.at("state.json"), "utf8"), "{}");

    const removed = s.run("uninstall.ps1", [], "y\n");
    assert.equal(removed.code, 0, removed.text);
    for (const name of ["catalog.db", "config.json", join("skills", "a__b")]) assert.ok(removed.text.includes(s.at("veri ğ", name)), removed.text);
    assert.ok(!removed.text.includes("notes.txt"));
    for (const gone of ["catalog.db", "config.json", join("skills", "a__b")]) {
      assert.ok(!existsSync(s.at("veri ğ", gone)), `${gone}\n${removed.text}`);
    }
    for (const stays of ["notes.txt", join("skills", "mine", "SKILL.md")]) {
      assert.ok(existsSync(s.at("veri ğ", stays)), stays);
    }
  });

  test(`${shell}: a folder that is not a useit home is left alone`, (t) => {
    const s = sandbox(t, shell);
    s.write(s.at("veri ğ", "skills", "mine", "SKILL.md"), "x");
    s.write(s.at("veri ğ", "config.json"), "{}");
    const done = s.run("uninstall.ps1", ["-RemoveData"]);
    assert.equal(done.code, 1, done.text);
    assert.match(done.text, /does not look like/);
    assert.ok(existsSync(s.at("veri ğ", "config.json")));
  });

  test(`${shell}: a config.json of another program stays`, (t) => {
    const s = sandbox(t, shell);
    const config = s.at("veri ğ", "config.json");
    for (const text of ['{"mode":"off","theme":"dark"}', "[]", "{", "null"]) {
      s.write(s.at("veri ğ", "catalog.db"), "x");
      s.write(config, text);
      const done = s.run("uninstall.ps1", ["-RemoveData"]);
      assert.equal(done.code, 0, done.text);
      assert.ok(!done.text.includes(config) && !existsSync(s.at("veri ğ", "catalog.db")), done.text);
      assert.equal(readFileSync(config, "utf8"), text);
    }
    s.write(s.at("veri ğ", "catalog.db"), "x");
    s.write(config, '\ufeff{"mode":"off","injection":"warn"}');
    assert.equal(s.run("uninstall.ps1", ["-RemoveData"]).code, 0);
    assert.ok(!existsSync(s.at("veri ğ")));
  });

  test(`${shell}: programs of the current folder do not run`, (t) => {
    const s = sandbox(t, shell);
    // As npm writes it: the shim looks for node by name.
    s.write(s.at("fake", "claude.cmd"), '@node "%~dp0claude.js" %*\r\n');
    for (const script of ["install.ps1", "uninstall.ps1"]) {
      s.write(s.at("veri ğ", "catalog.db"), "x");
      const done = s.run(script, script === "uninstall.ps1" ? ["-RemoveData"] : [], "n\n", s.path, s.trap());
      assert.equal(done.code, 0, done.text);
      assert.ok(!existsSync(s.at("trapped")), done.text);
    }
  });

  test(`${shell}: the data folder can be the root of a drive`, (t) => {
    const s = sandbox(t, shell);
    const drive = ["Q:", "R:", "U:", "V:", "W:"].find((name) => !existsSync(`${name}\\`));
    if (!drive) return t.skip("no free drive letter");
    s.write(s.at("veri ğ", "catalog.db"), "x");
    s.write(s.at("veri ğ", "sub", "x"), "x");
    execFileSync("subst", [drive, s.at("veri ğ")]);
    try {
      s.env["USEIT_HOME"] = `${drive}\\`;
      // Without its backslash the root would mean the current folder of the drive.
      const done = s.run("uninstall.ps1", ["-RemoveData"], "", s.path, `${drive}\\sub`);
      assert.equal(done.code, 0, done.text);
      assert.ok(done.text.includes(`${drive}\\catalog.db`), done.text);
      assert.ok(!existsSync(s.at("veri ğ", "catalog.db")));
    } finally {
      execFileSync("subst", [drive, "/d"]);
    }
  });

  test(`${shell}: missing or old requirements change nothing`, (t) => {
    const s = sandbox(t, shell);
    const fake = s.at("fake");
    const noNode = s.run("install.ps1", [], "", [fake, ...s.base]);
    assert.equal(noNode.code, 1);
    assert.match(noNode.text, /Node\.js is missing/);
    s.write(s.at("old", "node.cmd"), "@echo 22.15.0\r\n");
    const oldNode = s.run("install.ps1", [], "", [s.at("old"), fake, ...s.base]);
    assert.equal(oldNode.code, 1);
    assert.match(oldNode.text, /22\.15\.0 does not work/);
    const noClaude = s.run("install.ps1", [], "", [dirname(process.execPath), ...s.base]);
    assert.equal(noClaude.code, 1);
    assert.match(noClaude.text, /claude command is missing/);
    assert.ok(!existsSync(s.at("local app", "useit")) && s.userPath().length === 0);
  });

  test(`${shell}: uninstall without install succeeds, the old skill moves only after a yes`, (t) => {
    const s = sandbox(t, shell);
    const none = s.run("uninstall.ps1");
    assert.equal(none.code, 0, none.text);
    const skill = s.at("claude", "skills", "useit", "SKILL.md");
    s.write(skill, "x");
    assert.equal(s.run("install.ps1", [], "n\n").code, 0);
    assert.ok(existsSync(skill));
    assert.equal(s.run("install.ps1", [], "y\n").code, 0);
    assert.ok(!existsSync(skill) && existsSync(s.at("claude", "useit-skill.old", "SKILL.md")));
  });

  test(`${shell}: without a checkout an unreachable repository is named`, (t) => {
    const s = sandbox(t, shell);
    rmSync(join(s.source, ".claude-plugin"), { recursive: true });
    const done = s.run("install.ps1");
    assert.equal(done.code, 1, done.text);
    assert.match(done.text, /akiciemir\/useit cannot be reached/);
    assert.ok(!existsSync(s.at("local app", "useit")));
  });
}

test("Windows PowerShell is there to test the scripts", { skip: !windows }, () => {
  assert.ok(shells.includes("powershell"));
});
