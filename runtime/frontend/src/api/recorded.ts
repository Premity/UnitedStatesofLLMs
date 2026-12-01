import type { ReplayEvent } from "@/api/replay";
import type { RecordingInfo } from "@/types";

/**
 * Recorded evaluation runs, served as static files.
 *
 * The GitHub Pages build has no API. `evaluation/harness/pages.py` turns each
 * committed evaluation result into the event list replay already plays, and
 * writes them under `runs/` beside the bundle, with an `index.json` of every
 * case and arm. These are real model outputs played back, unlike the bundled
 * fixture, which is invented.
 */

/** One arm's run on one case, as the grid shows it. */
export interface RecordedCell {
  status: "completed" | "error";
  predicted: string | null;
  correct: boolean | null;
  confidence: number | null;
  /** Relative to `runs/`. Absent for a run that ended in an error. */
  path?: string;
}

export interface RecordedCase {
  id: string;
  title: string;
  court: string | null;
  year: number | null;
  synthetic: boolean;
  truth: string;
  runs: Record<string, RecordedCell>;
}

export interface RecordedIndex {
  arms: { key: string; letter: string; label: string }[];
  cases: RecordedCase[];
}

export interface Recording {
  recording: RecordingInfo;
  events: ReplayEvent[];
}

/** Whether this bundle is the static site of recorded runs. */
export function isStaticSite(): boolean {
  return import.meta.env.VITE_STATIC_RUNS === "1";
}

/** `runs/` under the deployed base path (`/UnitedStatesofLLMs/` on Pages). */
function runsUrl(path: string): string {
  return `${import.meta.env.BASE_URL}runs/${path}`;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(runsUrl(path));
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return (await response.json()) as T;
}

export const recorded = {
  index: () => getJson<RecordedIndex>("index.json"),
  run: (path: string) => getJson<Recording>(path),
};
