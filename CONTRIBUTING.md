# Contributing

Bug reports, fixes and ideas are welcome. For a larger change, open an issue first.

## Setup

You need Node 22.18 or a later 22.x, or 24 and newer, for the tests, which run the TypeScript sources directly. `dist/` itself runs from Node 22.16. TypeScript and `@types/node` are the only packages, and only for development.

```sh
git clone https://github.com/akiciemir/useit
cd useit
npm ci
npm run build
npm run check
npm test
```

`npm run build` compiles `src/` to `dist/`: first the Node sources, then the page of the web interface (`src/web/client/`, `tsconfig.web.json`) to `dist/web/client/`. Commit `dist/` together with the sources: a plugin install has no build step, and the tests fail when the two do not match. After you delete or rename a source file, delete `dist/` before you build. `npm run check` checks the types of the sources and the tests. `npm test` runs `tests/test.ts`, which loads every other test file.

The tests need no network and use temporary folders. To try a change by hand without touching your own catalog, set `USEIT_HOME` to an empty folder.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the modules and how they fit together.

## Rules for code

* No external runtime package. What Node does not offer is a small module of our own in `src/packages/<name>/`.
* All source is in `src/`, all tests are in `tests/`. No file in `src/` is larger than 10 KB: split it into a folder of the same name.
* Only TypeScript that Node can strip: no enums, namespaces or parameter properties.
* Name a test file `<main folder of the tested file>_<test>.ts`.
* Keep changes small and add a test for new behavior.
* The hook must never break a session: on any error it exits with 0 and prints nothing.
* Never run anything that comes from a skill.
* Write a comment only for something the code cannot show.
* Use [Conventional Commits](https://www.conventionalcommits.org/) for messages, for example `fix: keep the catalog when a repo is gone`.

## Bundled skills

Do not edit files in `bundled/` by hand. `node src/bundle/main.ts` creates them from the commits pinned in `sources.lock.json`. Report a problem in a skill to its author.

`src/library/` generates the separate `useit-library` repository in the same way: `node src/library/main.ts --out <folder>`. Do not edit that repository by hand either.

To suggest a source, open an issue with the repository and its license. Only content whose license allows redistribution can be bundled.

## Scanner rules

`src/safety/` decides what an agent may see. For a new rule:

* Add a case that must match and a harmless one that must not to `tests/safety_scan.ts`.
* Put an upper limit on every repeat in a regular expression, so that hostile input cannot slow it down.
* Use `blocked` only for strong evidence of harm. A skill that teaches defense must stay usable.

`src/injection/` has its own rules for text from web and MCP tools. A false alarm makes people switch the check off, so test a new rule on many harmless texts, not only on attacks. Never tune on the texts marked `unseen` in `tests/injection_attacks.json`.

Found a way around the scanner that hides something harmful? Describe the pattern in an issue, without a link to a live malicious skill.
