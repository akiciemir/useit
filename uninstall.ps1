#Requires -Version 5.1
# Removes what install.ps1 added. Asks before it deletes the data folder.
[CmdletBinding(SupportsShouldProcess)]
param(
    [switch]$KeepData,
    [switch]$RemoveData,
    # Registry key below HKCU that holds the user PATH. The tests point it elsewhere.
    [string]$PathKey = 'Environment'
)

$ErrorActionPreference = 'Stop'
if ($KeepData -and $RemoveData) {
    Write-Host 'Use -KeepData or -RemoveData, not both.'
    exit 1
}
$encoding = [Console]::OutputEncoding
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}
$failed = @()
# cmd.exe, which runs claude.cmd, looks for programs in the current folder first. That can be a cloned repository.
$oldSearch = $env:NoDefaultCurrentDirectoryInExePath
$env:NoDefaultCurrentDirectoryInExePath = '1'

function Invoke-Step($what, [scriptblock]$action) {
    try { & $action }
    catch {
        $script:failed += $what
        Write-Host "FAILED: $what. $($_.Exception.Message)" -ForegroundColor Red
    }
}

# Windows PowerShell turns the stderr of a program into errors, so only the exit code decides.
function Invoke-Claude {
    $ErrorActionPreference = 'Continue'
    $text = (& claude @args 2>&1 | ForEach-Object { "$_" }) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "claude $args failed: $text" }
    $text
}

function Get-ClaudeList {
    $ErrorActionPreference = 'Continue'
    $text = (& claude @args --json 2>$null) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "claude $args --json failed." }
    $list = $text | ConvertFrom-Json
    @($list)
}

Invoke-Step 'remove the Claude Code plugin' {
    if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
        throw 'The claude command is missing. Later run: claude plugin uninstall useit@useit; claude plugin marketplace remove useit'
    }
    if (Get-ClaudeList plugin list | Where-Object { $_.id -eq 'useit@useit' -and $_.scope -eq 'user' }) {
        if ($PSCmdlet.ShouldProcess('useit@useit', 'Uninstall the plugin')) {
            Invoke-Claude plugin uninstall useit@useit | Out-Null
            Write-Host 'Plugin removed.'
        }
    } else { Write-Host 'The plugin is not installed.' }
    if (Get-ClaudeList plugin marketplace list | Where-Object { $_.name -eq 'useit' }) {
        if ($PSCmdlet.ShouldProcess('useit', 'Remove the marketplace')) {
            Invoke-Claude plugin marketplace remove useit | Out-Null
            Write-Host 'Marketplace removed.'
        }
    }
}

$bin = Join-Path $env:LOCALAPPDATA 'useit\bin'
Invoke-Step 'remove the Start menu shortcut' {
    $path = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\useit web.lnk'
    if ((Test-Path -LiteralPath $path) -and $PSCmdlet.ShouldProcess($path, 'Delete')) {
        Remove-Item -LiteralPath $path -Force
        Write-Host 'Start menu shortcut removed.'
    }
}

Invoke-Step 'remove the useit command' {
    foreach ($name in 'useit.cmd', 'useit.mjs') {
        $path = Join-Path $bin $name
        if ((Test-Path -LiteralPath $path) -and $PSCmdlet.ShouldProcess($path, 'Delete')) { Remove-Item -LiteralPath $path -Force }
    }
    foreach ($folder in $bin, (Split-Path $bin)) {
        if ((Test-Path -LiteralPath $folder) -and -not (Get-ChildItem -LiteralPath $folder -Force) -and
            $PSCmdlet.ShouldProcess($folder, 'Delete the empty folder')) { Remove-Item -LiteralPath $folder -Force }
    }
}

Invoke-Step 'remove the useit command from the user PATH' {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($PathKey, $true)
    if (-not $key) { return }
    try {
        if ($key.GetValueNames() -notcontains 'Path') { return }
        $value = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
        $entries = $value.Split(';')
        $rest = @($entries | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ne $bin })
        if ($rest.Count -eq $entries.Count) { return }
        if (-not $PSCmdlet.ShouldProcess("HKCU\$PathKey Path", "Remove $bin")) { return }
        $key.SetValue('Path', ($rest -join ';'), $key.GetValueKind('Path'))
    } finally { $key.Close() }
    if ($PathKey -eq 'Environment') { [Environment]::SetEnvironmentVariable('USEIT_PATH_REFRESH', $null, 'User') }
    Write-Host 'Removed from your PATH.'
}

# Node does the walking: it never follows junctions and takes long paths and read-only files.
# Only single quotes inside: Windows PowerShell drops double quotes on the way to a program.
$js = @'
const fs = require('fs'), path = require('path');
const [mode, root] = process.argv.slice(1);
const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const has = (p) => fs.existsSync(p);
const ours = /^(catalog\.(db(\.corrupt)?|lock)(-wal|-shm|-journal)?|download\.lock(-wal|-shm|-journal)?|hook-state)$/;
const config = /^config\.json([.\w-]*\.tmp)?$/;
const skills = path.join(root, 'skills');
const downloaded = (e) => e.isDirectory() && (e.name.startsWith('.useit-') ||
  has(path.join(skills, e.name, '_manifest.json')) || has(path.join(skills, e.name, '_manifest.part')));
// Other programs use the name config.json too, so every setting in it must be one of useit.
const isOurs = (p) => {
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\ufeff/, ''));
    return data !== null && typeof data === 'object' && !Array.isArray(data) &&
      Object.keys(data).every((key) => key === 'mode' || key === 'injection');
  } catch { return false; }
};
const real = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch { return false; } };
const inside = real(skills) ? list(skills) : [];
const isHome = has(path.join(root, 'catalog.db')) || has(path.join(root, 'hook-state')) || inside.some(downloaded);
const targets = list(root).filter((e) => ours.test(e.name) || (config.test(e.name) && isOurs(path.join(root, e.name)))).map((e) => path.join(root, e.name))
  .concat(inside.filter(downloaded).map((e) => path.join(skills, e.name)));
if (mode === 'scan') {
  let bytes = 0;
  const size = (p) => { const s = fs.lstatSync(p); if (s.isDirectory()) list(p).forEach((e) => size(path.join(p, e.name))); else bytes += s.size; };
  targets.forEach(size);
  console.log((isHome ? 1 : 0) + ' ' + Math.ceil(bytes / 1048576));
  targets.forEach((p) => console.log(p));
} else if (isHome) {
  let failed = 0;
  for (const p of targets) {
    try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { failed = 1; console.error(e.message); }
  }
  for (const d of [skills, root]) { try { if (real(d)) fs.rmdirSync(d); } catch {} }
  process.exitCode = failed;
}
'@

$data = if ($env:USEIT_HOME) { $env:USEIT_HOME } else { Join-Path $env:USERPROFILE '.useit' }
if ($data -match '^~(?=$|[\\/])') { $data = $env:USERPROFILE + $data.Substring(1) }
Invoke-Step 'handle the data folder' {
    if (-not (Test-Path -LiteralPath $data)) { return }
    $data = (Get-Item -LiteralPath $data -Force).FullName
    # Windows PowerShell passes a quoted path with a backslash at its end wrongly. A drive root needs that backslash.
    if ($data -ne [IO.Path]::GetPathRoot($data)) { $data = $data.TrimEnd('\') }
    if ($KeepData) { Write-Host "Data kept in $data"; return }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw "Node.js is missing, so the data folder was left alone. Delete it by hand: $data"
    }
    $summary, $targets = @(node -e $js scan $data)
    $isHome, $megabytes = "$summary".Split(' ')
    if ($isHome -ne '1') { throw "$data does not look like a useit data folder. Nothing in it was deleted." }
    Write-Host "useit data: $data ($megabytes MB: catalog, downloaded skills, settings)"
    Write-Host 'This will be deleted:'
    $targets | ForEach-Object { Write-Host "  $_" }
    if (-not $RemoveData) {
        $answer = ''
        if (-not $WhatIfPreference) {
            # Without a console there is nobody to say yes.
            try { $answer = Read-Host 'Delete it? [y/N]' } catch {}
        }
        if ($answer -notmatch '^\s*(y|yes)\s*$') { Write-Host "Data kept in $data"; return }
    }
    if (-not $PSCmdlet.ShouldProcess($data, 'Delete the useit data')) { return }
    node -e $js delete $data
    if ($LASTEXITCODE -ne 0) { throw "Some files are in use. Close Claude Code and `"useit web`", then run this again." }
    if (Test-Path -LiteralPath $data) { Write-Host "useit data deleted. Other files were left in $data" }
    else { Write-Host 'useit data deleted.' }
}

Write-Host ''
Write-Host 'Skills and agents you copied with "useit enable" stay in your .claude folder.'
Write-Host 'If you added useit to opencode, remove its "plugins" entry.'
if ($failed) {
    Write-Host "Not finished. These steps failed: $($failed -join ', ')." -ForegroundColor Red
} elseif ($WhatIfPreference) {
    Write-Host 'Dry run: nothing was changed.'
} else {
    Write-Host 'useit is removed. Restart every open Claude Code session.'
}
$env:NoDefaultCurrentDirectoryInExePath = $oldSearch
try { [Console]::OutputEncoding = $encoding } catch {}
exit [int][bool]$failed
