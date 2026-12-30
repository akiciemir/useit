// Taken in full; from every other repo only the skills that skills.sh lists are taken.
export const FULL_REPOS = ["sickn33/agentic-awesome-skills", "wshobson/agents", "Yeachan-Heo/oh-my-claudecode"];
export const REPO = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]*[A-Za-z0-9_-]$/;

export const MAX_FILE = 200_000;
export const MAX_FOLDER = 2_000_000;
export const MAX_FILES = 100;
export const MAX_PATH = 240;
export const MAX_FAILURE_STREAK = 9;
export const SCRATCH = ".useit-download-";
export const REPLACED = ".useit-replaced-";

// An object, so that tests can lower the values.
export const limits = {
  workers: 3,
  minFree: 2_000_000_000,
  backoffSeconds: [15, 60, 180],
  gitSeconds: 600,
  scanSeconds: 60,
};

export class DownloadError extends Error {}

/** The repo is gone, private or empty: do not ask for it again. */
export class DeadRepo extends DownloadError {}

export class RateLimited extends DownloadError {}

export interface RepoPlan {
  repo: string;
  /** Undefined: every skill in the repo. */
  skills?: string[];
}
