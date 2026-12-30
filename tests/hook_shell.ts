import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { handle } from "../src/hook/index.ts";
import { writesFiles } from "../src/hook/shell.ts";
import { setEnv, tempHome } from "./helpers.ts";

function home(t: TestContext): void {
  setEnv(t, { USEIT_HOME: join(tempHome(t), "ev ğüş") });
}

function send(event: string, fields: Record<string, unknown>): Record<string, string> {
  return (handle({ session_id: "s1", hook_event_name: event, ...fields }) ?? {}) as Record<string, string>;
}

function tool(name: string, command?: string): string {
  const input = command === undefined ? { file_path: "C:\\ş.py" } : { command };
  return send("PreToolUse", { tool_name: name, tool_input: input }).permissionDecisionReason ?? "";
}

test("shell write is held back once", (t) => {
  home(t);
  send("UserPromptSubmit", { prompt: "login hatasını düzelt" });
  assert.equal(tool("Bash", "git status 2>&1"), "");
  assert.ok(tool("Bash", "echo ş > a.txt"));
  assert.equal(tool("PowerShell", "Set-Content a.txt x"), "");
  assert.equal(tool("Edit"), "");
});

test("shell commands that write", async (t) => {
  const bash = ["echo hi > a.txt", "echo hi >>a.txt", "cat > a.py <<'EOF'\nit's\nEOF", "cat <<EOF > a.py\nx\nEOF",
    'echo "a > b" > "my file.txt"', "ls | tee -a log.txt", "sed -i 's/a/b/' x.py", "sed -E -i.bak s/a/b/ x",
    "perl -pi -e 's/a/b/' x", "cd src && cp a b", "mv a b", "rm -rf build", "git apply fix.patch",
    "for f in *; do rm $f; done", "find . -name x | xargs rm -f", "make &> build.log",
    "python - <<'EOF'\nopen('a.txt', 'w').write('x')\nEOF", 'python3 -c "open(\\"a\\", \\"w\\")"',
    "python -X utf8 -c \"from pathlib import Path; Path('a').write_text('x')\"",
    "python -c \"open(os.path.join(a, b), encoding='utf-8', mode='a')\"",
    "node -e \"require('fs').writeFileSync('a', 'x')\""];
  const power = ["'x' > a.txt", '"C:\\dir\\" > a.txt', "Get-ChildItem | Out-File a.txt", "set-content -Path a -Value x",
    "Add-Content a x", "New-Item -ItemType File a", "Remove-Item -Recurse a", "$x = 1; Copy-Item a b",
    "[IO.File]::WriteAllText('a', 'x')", "Get-ChildItem | ForEach-Object { Move-Item $_ b }",
    "@'\nopen('a', 'w')\n'@ | python -"];
  for (const [name, commands] of [["Bash", bash], ["PowerShell", power]] as const) {
    for (const command of commands) {
      await t.test(command, () => assert.equal(writesFiles(name, command), true));
    }
  }
});

test("harmless shell commands", async (t) => {
  const bash = ["ls -la", "git status", "git diff > /dev/null", "npm test 2>&1 | tail -5", "ls 2>/dev/null", "x &>/dev/null",
    "x >/dev/null 2>&1", "x >> /dev/null", "echo 'a > b'", 'echo "a \\"b\\" > c"', 'grep -rn "rm -rf" . | head',
    "awk '$1 > 5' a.txt", "sed -n '1,5p' a.txt", "sed 's/-i/x/' a", "docker run --rm app", "npm install",
    "python -m unittest", "python -c 'print(1 > 0)'", "python - <<'EOF'\nif a > b:\n    open('a').read()\nEOF",
    "python -c \"open('a', 'rb').read()\"", "grep -rn \"write_text(\" src", "git apply --check fix.patch",
    "git log --format='%h -> %s'", "cargo build && cargo test", "ls | tee /dev/null", "cat a.py", "python build.py",
    "cat <<'EOF'\na > b; rm x\nEOF", "git log --grep=remove-item", ""];
  const power = ["Get-ChildItem -Recurse", "git status 2>$null", "git diff *> $null", "Write-Output 'a > b'", "Get-Content a.txt",
    'Write-Output "a `"b`" > c"', "if ($a -gt 1) { Get-Item b }", "Get-ChildItem | Where-Object Name -like '*rm *'",
    "@'\na > b\n'@ | python -", "npm test 2>&1 | Select-Object -Last 5", "Test-Path a"];
  for (const [name, commands] of [["Bash", bash], ["PowerShell", power]] as const) {
    for (const command of commands) {
      await t.test(command || "empty command", () => assert.equal(writesFiles(name, command), false));
    }
  }
});

test("hostile text is checked quickly", (t) => {
  home(t);
  const parts = [" ", "\n", "\r\n", "\t", "'", '"', ">", "> ", "(", "open(", "open(a, ", "sed -", "<<A\n", "python - ",
    "tee -a ", "git apply ", "'@\n", "<ide_a>", "<pasted_content", "<system-reminder>"];
  let slowest = 0;
  let worst = "";
  for (const start of ["", "python - ", "sed "]) {
    for (const part of parts) {
      const text = start + part.repeat(Math.floor(100_000 / part.length));
      const checks = {
        Bash: () => writesFiles("Bash", text),
        PowerShell: () => writesFiles("PowerShell", text),
        prompt: () => send("UserPromptSubmit", { session_id: "s", prompt: text }),
      };
      for (const [name, check] of Object.entries(checks)) {
        const began = performance.now();
        check();
        const took = performance.now() - began;
        if (took > slowest) [slowest, worst] = [took, `${name} ${JSON.stringify(start + part)}`];
      }
    }
  }
  assert.ok(slowest < 1500, `${slowest} ms: ${worst}`);
});

test("cut heredoc body is not a command", () => {
  assert.equal(writesFiles("Bash", "python - <<'EOF'\n" + "if a > b: pass\n".repeat(2000) + "EOF"), false);
});
