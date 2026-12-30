import { setTimeout as sleep } from "node:timers/promises";
import { DownloadError, FULL_REPOS, limits, REPO } from "./settings.js";
const SITE = "https://www.skills.sh/";
const MAX_BYTES = 50_000_000;
const TIMEOUT = 300_000;
async function get(url, signal) {
    for (const pause of [...limits.backoffSeconds, undefined]) {
        const timeout = AbortSignal.timeout(TIMEOUT);
        let wait;
        try {
            const response = await fetch(url, {
                headers: { "User-Agent": "useit" },
                signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            });
            if (response.ok) {
                const chunks = [];
                let size = 0;
                for await (const chunk of response.body ?? []) {
                    chunks.push(chunk);
                    size += chunk.length;
                    if (size >= MAX_BYTES)
                        break;
                }
                return Buffer.concat(chunks).subarray(0, MAX_BYTES).toString("utf8");
            }
            await response.body?.cancel();
            if ((response.status !== 403 && response.status !== 429) || pause === undefined) {
                throw new DownloadError(`${url}: HTTP ${response.status}`);
            }
            const after = response.headers.get("retry-after") ?? "";
            wait = /^\d+$/.test(after) ? Math.min(Number(after), 600) : pause;
        }
        catch (error) {
            signal?.throwIfAborted();
            if (error instanceof DownloadError)
                throw error;
            const { message, cause } = error;
            throw new DownloadError(`${url}: ${cause instanceof Error && cause.message ? cause.message : message}`);
        }
        await sleep(wait * 1000, undefined, { signal });
    }
    throw new DownloadError(`${url}: no answer`);
}
function locations(xml) {
    return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1].trim());
}
/** Every repo that skills.sh lists, largest first after the ones that are taken in full. */
export async function readSitemaps(signal) {
    const pages = locations(await get(SITE + "sitemap.xml", signal))
        .filter((url) => /^https:\/\/www\.skills\.sh\/sitemap-skills-\d+\.xml$/.test(url));
    const found = new Map();
    let entries = 0;
    let listed = 0;
    for (const page of pages) {
        for (const entry of locations(await get(page, signal))) {
            entries++;
            const [owner, name, skill, ...rest] = (entry.startsWith(SITE) ? entry.slice(SITE.length) : entry).split("/");
            const repo = `${owner}/${name}`;
            if (!skill || rest.length > 0 || !REPO.test(repo))
                continue;
            const plan = found.get(repo.toLowerCase()) ?? { repo, skills: [] };
            found.set(repo.toLowerCase(), plan);
            plan.skills.push(skill);
            listed++;
        }
    }
    if (entries === 0)
        throw new DownloadError("skills.sh returned no skills");
    for (const repo of FULL_REPOS)
        found.delete(repo.toLowerCase());
    const ordered = [...found.values()].sort((a, b) => b.skills.length - a.skills.length);
    return { repos: [...FULL_REPOS.map((repo) => ({ repo })), ...ordered], listed };
}
