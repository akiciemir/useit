import { posix } from "node:path";

const PAGES = "holds text copied from the web pages of others";

/** Skills under an open license that also hold content the license cannot cover. Found by search, then read one by one. */
const FOREIGN: ReadonlyMap<string, string> = new Map([
  ["refoundai/lenny-skills/*", "holds quotes from the podcast and newsletter of someone else"],
  ["orchestra-research/ai-research-skills/axolotl", PAGES],
  ["orchestra-research/ai-research-skills/deepspeed", PAGES],
  ["orchestra-research/ai-research-skills/llama-factory", PAGES],
  ["orchestra-research/ai-research-skills/unsloth", PAGES],
  ["github/awesome-copilot/game-engine", PAGES],
  ["giuseppe-trisciuoglio/developer-kit/nestjs", PAGES],
  ["giuseppe-trisciuoglio/developer-kit/shadcn-ui", PAGES],
  ["giuseppe-trisciuoglio/developer-kit/spring-boot-cache", PAGES],
  ["giuseppe-trisciuoglio/developer-kit/spring-boot-dependency-injection", PAGES],
  ["k-dense-ai/scientific-agent-skills/ginkgo-cloud-lab", PAGES],
  ["k-dense-ai/scientific-agent-skills/pi-agent", PAGES],
  ["nomadamas/k-skill/corporate-registration-consulting", "holds document forms collected from the web without a license"],
  ["nomadamas/k-skill/kakao-sync-signup", PAGES],
  ["nomadamas/k-skill/korean-slang-writing", "holds data from a wiki with a noncommercial license"],
  ["heygen-com/hyperframes/code-slice-hero", "holds GSAP, which has its own license"],
  ["heygen-com/hyperframes/cuboid-carousel", "holds GSAP, which has its own license"],
  ["heygen-com/hyperframes/frost-sequence-camera-orbit", "holds GSAP, which has its own license"],
  ["heygen-com/hyperframes/orbit-card", "holds GSAP, which has its own license"],
  ["openmontageinc/openmontage/music-to-video", "holds GSAP, which has its own license"],
  ["openmontageinc/openmontage/manimce-best-practices", "holds examples adapted from code with a noncommercial license"],
]);

export function foreignContent(id: string): string {
  const key = id.toLowerCase();
  return FOREIGN.get(key) ?? FOREIGN.get(`${posix.dirname(key)}/*`) ?? "";
}
