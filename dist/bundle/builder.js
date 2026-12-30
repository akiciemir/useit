// Turns accepted upstream files into bundled items.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { parseMarkdown } from "../packages/frontmatter/index.js";
import { readItem } from "../parse.js";
import { scan } from "../safety/index.js";
import { ALLOWED } from "./licenses.js";
import { AAS } from "./lock.js";
import { checkText, fnmatch, MAX_PATH, MAX_POPULAR_BYTES, MAX_SKILL_BYTES, pickFiles, safeName, sketch, Skip } from "./selection.js";
import { folderTerms, repoTerms } from "./terms.js";
import { length } from "./text.js";
export class Builder {
    lock;
    out;
    items = [];
    skipped = new Map();
    credits = new Map();
    paths = new Set();
    sketches = [];
    byGram = new Map();
    installs = new Map();
    terms = new Map();
    constructor(lock, out) {
        this.lock = lock;
        this.out = out;
        for (const [repo, value] of Object.entries(lock.skills_sh)) {
            const installs = value.installs instanceof Map ? [...value.installs] : Object.entries(value.installs);
            for (const [name, count] of installs)
                this.installs.set(`${repo}/${name}`.toLowerCase(), count);
        }
    }
    skip(why, ...ids) {
        const list = this.skipped.get(why) ?? [];
        list.push(...ids);
        this.skipped.set(why, list);
    }
    duplicate(name, text) {
        const mine = sketch(text);
        const shared = new Map();
        for (const gram of mine) {
            for (const i of this.byGram.get(gram) ?? [])
                shared.set(i, (shared.get(i) ?? 0) + 1);
        }
        for (const [i, count] of shared) {
            const [otherName, other] = this.sketches[i];
            if (count / (mine.size + other.size - count) > 0.6
                || (otherName === name && count / Math.min(mine.size, other.size) > 0.5))
                return undefined;
        }
        return mine;
    }
    add(kind, source, rawName, files, license, terms, note = "") {
        const name = safeName(rawName);
        const id = `${source.repo}/${name}`;
        const base = `${kind}s/${source.repo.replaceAll("/", "__")}`;
        const relative = kind === "skill" ? `${base}/${name}/SKILL.md` : `${base}/${name}.md`;
        let mine;
        let item;
        let report;
        try {
            for (const [pattern, why] of Object.entries(this.lock.exclude)) {
                if (fnmatch(id, pattern))
                    throw new Skip(`excluded by hand: ${why}`);
            }
            if (!ALLOWED.has(license))
                throw new Skip("license");
            const main = files.get(kind === "skill" ? "SKILL.md" : `${name}.md`);
            if (!main)
                throw new Error(`${id}: main file missing`);
            const text = main.toString("utf8");
            checkText(text);
            const sample = this.duplicate(name, text);
            if (!sample)
                throw new Skip("duplicate");
            mine = sample;
            if (this.paths.has(relative.toLowerCase()))
                throw new Skip("duplicate");
            const root = join(this.out, kind === "skill" ? `${base}/${name}` : base);
            if ([...files.keys()].some((f) => length(`${base}/${name}/${f}`) > MAX_PATH))
                throw new Skip("path not usable on Windows");
            for (const [file, data] of files) {
                mkdirSync(dirname(join(root, file)), { recursive: true });
                writeFileSync(join(root, file), data);
            }
            const target = kind === "skill" ? root : join(this.out, relative);
            report = scan(target);
            const found = readItem(join(this.out, relative), kind, "bundled", {
                name, id, repo: source.repo, license, risk: report.risk,
                installs: kind === "skill" ? this.installs.get(id.toLowerCase()) ?? 0 : 0,
            });
            if (!found || report.risk === "blocked" || length(found.description) < 25) {
                rmSync(target, { recursive: true });
                throw new Skip(report.risk === "blocked" ? `blocked: ${report.reasons.join("; ")}` : "no description");
            }
            item = found;
        }
        catch (error) {
            if (!(error instanceof Skip))
                throw error;
            this.skip(error.message, id);
            return;
        }
        item.path = relative;
        this.paths.add(relative.toLowerCase());
        for (const gram of mine) {
            const list = this.byGram.get(gram);
            if (list)
                list.push(this.sketches.length);
            else
                this.byGram.set(gram, [this.sketches.length]);
        }
        this.sketches.push([name, mine]);
        this.items.push([item, report]);
        const key = [source.repo, source.commit, license, ...terms];
        const id2 = JSON.stringify(key);
        const credit = this.credits.get(id2) ?? { key, items: [] };
        credit.items.push([item, note]);
        this.credits.set(id2, credit);
    }
    skill(source, folder, name, given, note = "") {
        let files;
        let license;
        let terms;
        try {
            files = pickFiles(source.read(source.folder(folder)), folder, source.repo === AAS ? MAX_SKILL_BYTES : MAX_POPULAR_BYTES);
            const main = files.get("SKILL.md");
            if (!main)
                throw new Skip("no SKILL.md");
            const { meta } = parseMarkdown(main.toString("utf8"));
            ({ license, terms } = folderTerms(folder, files, meta, given ?? this.repoLicense(source)));
        }
        catch (error) {
            if (!(error instanceof Skip))
                throw error;
            this.skip(error.message, `${source.repo}/${safeName(name)}`);
            return;
        }
        this.add("skill", source, name, files, license, terms, note);
    }
    repoLicense(source) {
        let given = this.terms.get(source);
        if (!given) {
            given = repoTerms(source);
            this.terms.set(source, given);
        }
        return given;
    }
    agent(source, path, taken) {
        let name = posix.parse(path).name;
        if (taken.has(name))
            name = `${path.split("/")[1]}-${name}`;
        const { license, terms } = this.repoLicense(source);
        const before = this.items.length;
        this.add("agent", source, name, new Map([[`${safeName(name)}.md`, source.file(path)]]), license, terms);
        if (this.items.length > before)
            taken.add(name);
    }
}
