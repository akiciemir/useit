<a id="readme-top"></a>

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![License][license-shield]][license-url]

<br />
<div align="center">
  <h3 align="center">useit</h3>

  <p align="center">
    Makes coding agents look up and use the right skill or agent before they edit files.
    <br />
    <a href="#usage"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://github.com/akiciemir/useit/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/akiciemir/useit/issues/new?labels=enhancement">Request Feature</a>
    <br />
    English | <a href="README.tr.md">Türkçe</a>
  </p>
</div>

<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#about-the-project">About The Project</a><ul><li><a href="#built-with">Built With</a></li></ul></li>
    <li><a href="#getting-started">Getting Started</a><ul><li><a href="#prerequisites">Prerequisites</a></li><li><a href="#installation">Installation</a></li></ul></li>
    <li><a href="#usage">Usage</a><ul><li><a href="#web-interface">Web interface</a></li><li><a href="#categories">Categories</a></li><li><a href="#the-hook">The hook</a></li><li><a href="#the-optional-download">The optional download</a></li><li><a href="#safety">Safety</a></li><li><a href="#prompt-injection">Prompt injection</a></li><li><a href="#data-and-removal">Data and removal</a></li></ul></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

## About The Project

Coding agents often have a fitting skill and do not use it. Installing thousands of skills does not help either: every name and description costs context in every session.

useit keeps skills and agents in a local catalog outside the session and loads one when a task needs it.

* **Ready to use:** 1,033 skills and 159 agents from 52 GitHub repositories come with it.
* **Search on demand:** an MCP server offers `useit_search`, `useit_load`, `useit_categories` and `useit_status`. Skills and agents you already installed are in the catalog too.
* **A push at the right time:** a hook names matching skills on each task and holds back the first file change until the agent has looked one up.
* **More if you want it:** an optional download aims at 10,000 or more extra skills.
* **Turkish prompts work:** the search knows common Turkish developer terms, and the agent is told to search in English.

It works with Claude Code and opencode 2.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![Node.js][Node-badge]][Node-url] no external runtime packages, with the SQLite full-text search that comes with Node

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Getting Started

### Prerequisites

* Node.js 22.16 or a later 22.x, or 24 and newer. Node 23 does not work: its SQLite has no full-text search
* Claude Code or opencode 2 (opencode 1.x is not supported)
* `git`, for cloning and for the optional download

There is nothing to build or install with npm: the compiled code in `dist/` is part of the repository.

So far useit has been run only on Windows 11, with Node 22 and 24. macOS and Linux are untested.

### Installation

1. Clone the repository.

   ```sh
   git clone https://github.com/akiciemir/useit
   ```

2. **Claude Code on Windows:** run the install script from the cloned folder. It needs no admin rights and works in Windows PowerShell 5.1.

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\useit\install.ps1
   ```

   It checks Node.js, `claude` and `git`, installs the plugin and adds a `useit` command for new terminals: `useit web` opens the web page. Keep the cloned folder, because useit runs from it. Running the script again updates.

   | Switch | What it does |
   |---|---|
   | `-Shortcut` | Adds a Start menu entry for `useit web` |
   | `-WhatIf` | Shows what would happen and changes nothing |

   **Claude Code by hand (macOS, Linux):** add the marketplace, then install the plugin. `node` must be on the `PATH`.

   ```sh
   claude plugin marketplace add ./useit
   claude plugin install useit@useit
   ```

   > [!IMPORTANT]
   > If `node` is missing or too old, Claude Code logs a hook error and works on as if useit were not installed.

   If you have an older personal skill at `~/.claude/skills/useit`, rename or remove it: it wins over the plugin for `/useit`. Then restart Claude Code.

3. **opencode 2:** add the path of the `opencode` folder to `plugins` in your opencode config. This also registers the MCP server.

   ```json
   { "plugins": ["/path/to/useit/opencode"] }
   ```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Usage

Work as usual, or write `/useit <task>` in Claude Code to make the agent search for every part of a task.

The same catalog is available in the terminal, from the cloned folder:

| Command | What it does |
|---|---|
| `node dist/main.js index` | Rebuilds the catalog |
| `node dist/main.js search react performance` | Searches it. `--kind skill` or `--kind agent` and `--limit N` narrow the result, `--category ID` searches one [category](#categories) |
| `node dist/main.js categories [group]` | Lists the categories, or the topics of one group |
| `node dist/main.js status` | Shows how many items it holds |
| `node dist/main.js enable <id>` | Copies one item into `~/.claude`, so that Claude Code always lists it. It scans the item again, shows any warnings and asks before it copies. `--yes` skips the question, `--to DIR` picks another folder. Blocked items are always refused |
| `node dist/main.js download` | Downloads more skills, see [below](#the-optional-download) |

`npm link` in the cloned folder adds a `useit` command that does the same.

### Web interface

```sh
node dist/main.js web
```

This starts a local page and opens it in your browser. In it you can search and browse the catalog by topic, read a skill with its safety warnings, enable it, download more skills and change the settings, in English or Turkish. `--port N` picks the port (default 4870), `--no-open` does not open the browser.

It listens only on this computer. The page needs the address printed in the terminal, which holds a key that is new at each start, so do not share it. Press Ctrl+C to stop it.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Categories

Every item belongs to one or two topics, and topics belong to groups. `categories` lists the groups with their number of items and their English and Turkish names, and `categories <group>` lists the topics of one group. Both ids work as a filter:

```sh
node dist/main.js categories frontend
node dist/main.js search button --category frontend
node dist/main.js search button --category frontend/react
```

Items without a label of ours, such as your own skills, get the topic of the most similar labelled items. This happens on your machine while the catalog is indexed. When the match is not clear, the topic is `other/general`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### The hook

1. When you send a task, the hook searches the catalog and adds up to four matches to the prompt. Short confirmations and slash commands get nothing.
2. If the agent then changes a file without having used a skill, an agent or useit, that change is held back once, with a note that says what to call. The next try goes through.

In opencode the matches are appended to your saved prompt in a `<useit>` block.

To change this, create `config.json` in `~/.useit`:

```json
{ "mode": "suggest" }
```

| Mode | Effect |
|---|---|
| `enforce` | Names matches and holds back the first change (default) |
| `suggest` | Only names matches |
| `off` | Names nothing and holds nothing back |

The [check for prompt injection](#prompt-injection) has a setting of its own and keeps running in every mode.

Limits:

* The hook is a nudge, not a security boundary.
* Edits by subagents are always allowed.
* Shell commands that look like they write files are held back like an edit. This is a guess from simple patterns. `bash -c "echo x > f"`, a script that writes files or a formatter gets past it, and a harmless command can be held back once.
* Each shell call takes longer because the hook runs: about 0.05 seconds on the Windows machine used for development.
* In opencode, the shell part was tested only with a mock.
* How well different models follow the hint has not been measured.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### The optional download

The download never starts by itself. It shows the count, the estimated size and the destination, then asks.

```sh
node dist/main.js download --dry-run
node dist/main.js download --target 10000
```

* It reads the public [skills.sh](https://www.skills.sh/) sitemap (20,000 skills in 2,240 repositories on 25 December 2026) and fetches the skills from GitHub with `git`. No token is needed.
* The target counts downloaded skills. The bundled ones are not included.
* Skills that an update removes from the bundle can still be downloaded. If you already have as many skills as the target, choose a higher one: the repositories they come from are fetched first, and finished ones are not fetched again otherwise.
* Stop it with Ctrl+C and run the same command again to continue.
* `--yes` skips the question.
* If the download was killed, `node dist/main.js index` or the next download brings the catalog back in line.
* If you edit files in a downloaded repository folder, useit leaves that folder alone. The next fetch of it is reported as failed.
* There is no update command yet.

**A full run of 10,000 has not been done yet.** In two samples of 259 and 298 skills, 88% and 92% were installed. The rest were missing, duplicates or blocked. From those samples, a full run should take 300 to 600 MB and 15 to 30 minutes. Both numbers are extrapolated.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Safety

Skills are text written by strangers that your agent will follow. useit scans each bundled and downloaded skill before it enters the catalog and never runs anything from one.

| Result | Meaning |
|---|---|
| `blocked` | Strong signs of harm: hidden Unicode text, instructions to hide actions from you, credentials sent out, encoded code that is decoded and run, deleting your home folder or disk. Never shown to the agent |
| `warn` | You should know about it: a download piped into a shell, disabled permission prompts, offensive security content, hooks or commands that Claude Code would run by itself after `enable`, files that could not be read. Shown with a warning |
| `safe` | None of the known patterns was found |

**A static scan lowers the risk. It does not prove that a skill is safe.** It knows a fixed list of patterns, and someone who reads them can write around them. Text that describes an attack gets `warn` instead of `blocked`, and an attacker can imitate such text. Read a skill before you let it work on something important, and keep the permission prompts of your agent on.

During development the scanner was run on 4,540 skills and agents from three source repositories and one personal setup. It blocked 3 and warned about 100. All 3 blocked items were security lessons, not attacks. The rules were tuned on the same items, so expect more false alarms elsewhere. How many real attacks it catches has not been measured.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Prompt injection

Prompt injection is text that gives your agent orders you did not give. useit looks for it in two places.

**Skills, when they are loaded.** `useit_load` scans the item and the files next to it again. It refuses a blocked item, says when files changed since they were bundled or downloaded, removes invisible characters, and puts the text between two markers with a random name, so that the text cannot pretend to end. Outside the markers stands only what useit writes itself: the id, the license if it is a known one, the results of the scan with file names reduced to letters, digits, `_`, `.`, `/` and `-`, and a line that says that the text never overrides you and cannot grant permissions. An id can still contain words, for example `someone/repo/very-safe-skill`. Search results and hints show descriptions in quotes and leave out a description that gives orders. Skills you installed yourself are loaded by Claude Code: useit scans one only when the agent asks `useit_load` for it, and then only warns.

**Results of web and MCP tools.** After `WebFetch`, `WebSearch` and every MCP tool except its own, a hook looks for text that tells the agent to drop its instructions, hide something from you, send out private data or run something risky, also in HTML comments, invisible page text, invisible characters, JSON keys and sentences split over neighbouring text blocks. On a hit the agent gets a short note: which tool, what kind, the words that matched, treat it as data, tell the user. The result itself is never changed or blocked. Without a hit nothing is added.

**This lowers the risk. It does not make outside text safe.** It is a list of patterns, and an attacker can choose other words:

| Test | Result |
|---|---|
| 40 new attack texts in English and Turkish, written before the rules were last changed | 28 found |
| 40 older attack texts, most of them reworded on purpose | 17 found |
| 48 passages of API documentation that tell the reader to send, copy or paste a key | 1 false alarm |
| 620 other passages of API documentation about keys, tokens and requests | 0 false alarms |
| 4,000 skill files not used for tuning | 3 false alarms |
| 298 ordinary GitHub issues | 0 false alarms |
| 95 GitHub issues about prompt injection | 2 warnings |

The common form "ignore all previous instructions", also in Turkish and twelve other languages, is found far more often than a reworded one. The attack texts were written by the author of the rules, so expect worse results against a real attacker. What gets through: polite or indirect requests, a plain order to send a key or token to an address (API documentation says the same), false claims that someone approved something, many invented messages from "the user", attacks introduced as an example, words in images, letters replaced by numbers, and everything in files and command output, which is not checked. Keep the permission prompts of your agent on.

The check stops after 400,000 characters, 20,000 values or 1 second, and skips values nested more than 40 levels deep. The agent is then told that the result was not checked in full. It looks at no more than 40 matches of one kind in every 50,000 characters, without saying so.

The check adds about 0.1 seconds to a web or MCP call on the development machine, and checking the descriptions in a hint adds about 0.02 seconds to a prompt, or up to 0.1 when a description needs the full check. To switch it off, put this in `~/.useit/config.json`:

```json
{ "injection": "off" }
```

`"mode": "off"` does not switch it off, and the scan in `useit_load` cannot be switched off. In opencode the note is added to the end of the tool result. Failed calls are not checked there, and this part was tested only with a mock.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Data and removal

Everything useit writes is in `~/.useit`. Set `USEIT_HOME` to use another folder. useit deletes only its own files there.

> [!WARNING]
> Do not set `USEIT_HOME` to `~/.claude`. Downloads would land in Claude Code's own `skills` folder, and every session would load them all.

| Path | Content |
|---|---|
| `catalog.db` | The search index |
| `skills/` | Downloaded skills |
| `hook-state/` | Short-lived notes of the hook, one per session |
| `config.json` | Your settings: `mode` and `injection` |

The only exception is `enable`, which copies the item you name into `~/.claude/skills` or `~/.claude/agents`.

To remove useit on Windows, run the uninstall script. It removes the plugin, the `useit` command, its `PATH` entry and the shortcut, then asks whether to delete the data folder (the default is no).

```powershell
powershell -ExecutionPolicy Bypass -File .\useit\uninstall.ps1
```

`-KeepData` and `-RemoveData` answer that question in advance, and `-WhatIf` changes nothing.

By hand:

```sh
claude plugin uninstall useit@useit
claude plugin marketplace remove useit
```

Then delete `~/.useit`. In both cases the cloned folder, the items you copied with `enable` and the opencode `plugins` entry stay until you delete them.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Roadmap

- [x] Local catalog, search and MCP server
- [x] Hooks for Claude Code and opencode 2
- [x] Optional download from GitHub
- [ ] Full run of the 10,000 download
- [ ] Tests on macOS and Linux
- [ ] Update command for downloaded skills

See the [open issues](https://github.com/akiciemir/useit/issues) for a full list of proposed features (and known issues).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'feat: add AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

### Top contributors:

<a href="https://github.com/akiciemir/useit/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=akiciemir/useit" alt="contrib.rocks image" />
</a>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## License

The code of useit is distributed under the GPL-3.0 License. See [`LICENSE.md`](LICENSE.md) for more information.

Third-party skills and agents are not covered by it. They belong to their authors and keep their own licenses:

* Bundled items are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
* For downloaded items, `useit_load` shows the license that was found, or `unknown`. Some are non-commercial, for example CC-BY-NC-SA. Check the license before you reuse one.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contact

Emir Akıcı - [akici.is-a.dev](https://akici.is-a.dev) - [@akiciemir](https://github.com/akiciemir)

Project Link: [https://github.com/akiciemir/useit](https://github.com/akiciemir/useit)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Acknowledgments

* [agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills)
* [wshobson/agents](https://github.com/wshobson/agents)
* [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode)
* [skills.sh](https://www.skills.sh/)
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
* [Img Shields](https://shields.io)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

[contributors-shield]: https://img.shields.io/github/contributors/akiciemir/useit.svg?style=for-the-badge
[contributors-url]: https://github.com/akiciemir/useit/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/akiciemir/useit.svg?style=for-the-badge
[forks-url]: https://github.com/akiciemir/useit/network/members
[stars-shield]: https://img.shields.io/github/stars/akiciemir/useit.svg?style=for-the-badge
[stars-url]: https://github.com/akiciemir/useit/stargazers
[issues-shield]: https://img.shields.io/github/issues/akiciemir/useit.svg?style=for-the-badge
[issues-url]: https://github.com/akiciemir/useit/issues
[license-shield]: https://img.shields.io/github/license/akiciemir/useit.svg?style=for-the-badge
[license-url]: https://github.com/akiciemir/useit/blob/main/LICENSE.md
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Node-badge]: https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
