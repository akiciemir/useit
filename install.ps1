#Requires -Version 5.1
# Installs the useit plugin for Claude Code and a "useit" command for new terminals.
[CmdletBinding(SupportsShouldProcess)]
param(
    # Also adds a Start menu entry that runs "useit web".
    [switch]$Shortcut,
    # Registry key below HKCU that holds the user PATH. The tests point it elsewhere.
    [string]$PathKey = 'Environment'
)

$ErrorActionPreference = 'Stop'
$repo = 'akiciemir/useit'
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

$problems = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    $problems += 'Node.js is missing. Install Node 24 from https://nodejs.org (or: winget install OpenJS.NodeJS.LTS), then open a new terminal.'
} else {
    $version = "$(node -p process.versions.node)"
    $major, $minor = [int[]]($version.Split('.')[0..1])
    if ($major -lt 22 -or $major -eq 23 -or ($major -eq 22 -and $minor -lt 16)) {
        $problems += "Node.js $version does not work: useit needs 22.16+ or 24+. Install Node 24 from https://nodejs.org, then open a new terminal."
    }
}
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
    $problems += 'The claude command is missing. Install Claude Code (https://code.claude.com/docs/en/setup), then open a new terminal.'
}
if ($problems) {
    $problems | ForEach-Object { Write-Host $_ -ForegroundColor Red }
    Write-Host 'Nothing was changed.'
    $env:NoDefaultCurrentDirectoryInExePath = $oldSearch
    try { [Console]::OutputEncoding = $encoding } catch {}
    exit 1
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Warning 'git is missing. It is needed to install from GitHub and for "useit download". Install it with: winget install Git.Git'
}

$checkout = $PSScriptRoot -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.claude-plugin\marketplace.json'))
$source = if ($checkout) { $PSScriptRoot } else { $repo }
$claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.claude' }
$bin = Join-Path $env:LOCALAPPDATA 'useit\bin'

$installed = $false
Invoke-Step 'install the Claude Code plugin' {
    if (-not $PSCmdlet.ShouldProcess("useit@useit from $source", 'Install the Claude Code plugin')) { return }
    try { Invoke-Claude plugin marketplace add $source | Out-Null }
    catch {
        if ($checkout) { throw }
        throw "The GitHub repository $repo cannot be reached (it is not published yet, or there is no connection or no git). Run install.ps1 from a cloned folder instead. $($_.Exception.Message)"
    }
    if (-not $checkout) { Invoke-Claude plugin marketplace update useit | Out-Null }
    $have = Get-ClaudeList plugin list | Where-Object { $_.id -eq 'useit@useit' -and $_.scope -eq 'user' }
    if ($have) {
        Invoke-Claude plugin update useit@useit | Out-Null
        if (-not $have.enabled) { Invoke-Claude plugin enable useit@useit | Out-Null }
        Write-Host "Plugin useit@useit updated (from $source)."
    } else {
        Invoke-Claude plugin install useit@useit | Out-Null
        Write-Host "Plugin useit@useit installed (from $source)."
    }
    $script:installed = $true
}

$old = Join-Path $claudeDir 'skills\useit'
if (Test-Path -LiteralPath $old) {
    Invoke-Step 'rename the old useit skill' {
        Write-Host "An older personal skill in $old hides /useit of the plugin."
        $new = Join-Path $claudeDir 'useit-skill.old'
        if (Test-Path -LiteralPath $new) { $new += "-$(Get-Date -Format yyyyMMdd-HHmmss)" }
        $answer = ''
        if (-not $WhatIfPreference) {
            # Without a console there is nobody to say yes.
            try { $answer = Read-Host "Rename it to $new ? [y/N]" } catch {}
        }
        if ($answer -match '^\s*(y|yes)\s*$') {
            Move-Item -LiteralPath $old -Destination $new
            Write-Host "Moved to $new"
        } else {
            Write-Host 'Left as it is. Rename or remove it yourself to get /useit from the plugin.'
        }
    }
}

# The command runs the folder the marketplace points to: unlike the plugin cache, it keeps its path across updates.
$main = $null
if ($installed) {
    Invoke-Step 'find the installed files' {
        $market = Get-ClaudeList plugin marketplace list | Where-Object { $_.name -eq 'useit' }
        $path = Join-Path $market.installLocation 'dist\main.js'
        if (-not (Test-Path -LiteralPath $path)) { throw "$path is missing." }
        $script:main = $path
    }
} elseif ($WhatIfPreference -and $checkout) {
    $main = Join-Path $PSScriptRoot 'dist\main.js'
}

if ($main) {
    Invoke-Step 'create the useit command' {
        if (-not $PSCmdlet.ShouldProcess($bin, 'Write useit.cmd')) { return }
        New-Item -ItemType Directory -Force -Path $bin | Out-Null
        # cmd.exe reads batch files in the console code page, so the path with its letters goes into a UTF-8 module.
        $url = ([Uri]$main).AbsoluteUri.Replace("'", '%27')
        [IO.File]::WriteAllText((Join-Path $bin 'useit.mjs'), "import '$url';`n", (New-Object Text.UTF8Encoding $false))
        # Without the variable, cmd.exe would run a node.cmd or node.exe of the current folder.
        $lines = '@setlocal', '@set NoDefaultCurrentDirectoryInExePath=1', '@node "%~dp0useit.mjs" %*', ''
        [IO.File]::WriteAllText((Join-Path $bin 'useit.cmd'), ($lines -join "`r`n"), [Text.Encoding]::ASCII)
        Write-Host "Command written: $(Join-Path $bin 'useit.cmd')"
    }

    Invoke-Step 'add the useit command to the user PATH' {
        $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($PathKey)
        try {
            # Unexpanded, so that %VARIABLES% in other entries survive. Never setx: it cuts long values.
            $value = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
            $kind = if ($key.GetValueNames() -contains 'Path') { $key.GetValueKind('Path') } else { 'ExpandString' }
            $have = $value.Split(';') | Where-Object {
                [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -eq $bin
            }
            if ($have) { Write-Host 'The PATH already has it.'; return }
            if (-not $PSCmdlet.ShouldProcess("HKCU\$PathKey Path", "Add $bin")) { return }
            $next = if ($value -and -not $value.EndsWith(';')) { "$value;$bin" } else { "$value$bin" }
            $key.SetValue('Path', $next, $kind)
        } finally { $key.Close() }
        # Deleting a variable that does not exist tells running programs that the environment changed.
        if ($PathKey -eq 'Environment') { [Environment]::SetEnvironmentVariable('USEIT_PATH_REFRESH', $null, 'User') }
        $env:Path = "$env:Path;$bin"
        Write-Host "Added to your PATH: $bin"
    }

    if ($Shortcut) {
        Invoke-Step 'create the Start menu shortcut' {
            $path = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\useit web.lnk'
            if (-not $PSCmdlet.ShouldProcess($path, 'Create the shortcut')) { return }
            New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
            # Not WScript.Shell: it cannot save a path with letters outside the code page of the system. This one edits a file that exists.
            [IO.File]::WriteAllBytes($path, [byte[]]@())
            $link = (New-Object -ComObject Shell.Application).NameSpace((Split-Path $path)).ParseName((Split-Path $path -Leaf)).GetLink
            $link.Path = (Get-Command node -CommandType Application | Select-Object -First 1).Source
            $link.Arguments = "`"$(Join-Path $bin 'useit.mjs')`" web"
            $link.WorkingDirectory = $env:USERPROFILE
            $link.Description = 'useit web page'
            $link.Save()
            Write-Host "Start menu shortcut: $path"
        }
    }
}

Write-Host ''
if ($failed) {
    Write-Host "Not finished. These steps failed: $($failed -join ', ')." -ForegroundColor Red
} elseif ($WhatIfPreference) {
    Write-Host 'Dry run: nothing was changed.'
} else {
    Write-Host 'useit is installed.'
    Write-Host 'Restart every open Claude Code session.'
    Write-Host 'Web page: open a new terminal and run "useit web".'
    if ($checkout) {
        Write-Host "Keep this folder: useit runs from it ($PSScriptRoot)."
        Write-Host "opencode 2: add this to your opencode config: `"plugins`": [`"$($PSScriptRoot.Replace('\', '/'))/opencode`"]"
    }
}
$env:NoDefaultCurrentDirectoryInExePath = $oldSearch
try { [Console]::OutputEncoding = $encoding } catch {}
exit [int][bool]$failed
