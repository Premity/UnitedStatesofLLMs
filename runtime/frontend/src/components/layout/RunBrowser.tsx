import { useCallback, useEffect, useMemo, useState } from "react";

import { recorded } from "@/api/recorded";
import type { RecordedCase, RecordedCell, RecordedIndex, Recording } from "@/api/recorded";
import { useReplay } from "@/hooks/useReplay";

/**
 * The static site's stand-in for the question form.
 *
 * Every scored case against every arm, as the evaluation report's per-case
 * table lays it out. Choosing a cell plays that recorded run through the same
 * replay path the fixture uses, so the courtroom, transcript and dissent log
 * render it exactly as they would a live debate.
 */

const OUTCOME_SHORT: Record<string, string> = {
  affirmed: "aff.",
  rejected: "rej.",
  indeterminate: "ind.",
};

function short(outcome: string | null): string {
  return outcome ? (OUTCOME_SHORT[outcome] ?? outcome) : "—";
}

function cellLabel(cell: RecordedCell): string {
  if (cell.status !== "completed") return "error";
  const mark = cell.correct ? "✓" : "✗";
  const conf = cell.confidence == null ? "" : ` ${cell.confidence.toFixed(2)}`;
  return `${mark} ${short(cell.predicted)}${conf}`;
}

export function RunBrowser() {
  const [index, setIndex] = useState<RecordedIndex | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ caseId: string; arm: string } | null>(null);
  const [current, setCurrent] = useState<Recording | null>(null);
  /** Play on its own, or advance one turn per press. */
  const [mode, setMode] = useState<"play" | "step">("play");
  /** Bumped to (re)start the chosen run once the hook holds its events. */
  const [cue, setCue] = useState(0);

  const replay = useReplay(
    current ? { events: current.events, recording: current.recording } : undefined,
  );

  useEffect(() => {
    let cancelled = false;
    recorded
      .index()
      .then((found) => {
        if (!cancelled) setIndex(found);
      })
      .catch((e: Error) => {
        if (!cancelled) setLoadError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Runs after the render that hands the hook the new events, so start and
  // restart act on the chosen run rather than the previous one.
  useEffect(() => {
    if (!current || cue === 0) return;
    if (mode === "play") void replay.start();
    else replay.restart();
    // Driven by the cue alone: re-running on every new hook callback would
    // restart a run on each step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue]);

  const choose = useCallback(async (c: RecordedCase, arm: string) => {
    const cell = c.runs[arm];
    if (!cell?.path) return;
    setSelected({ caseId: c.id, arm });
    try {
      const rec = await recorded.run(cell.path);
      setCurrent(rec);
      setCue((n) => n + 1);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  /** Switching mode replays the current run from the start in that mode. */
  const switchMode = (next: "play" | "step") => {
    if (next === mode) return;
    setMode(next);
    if (current) setCue((n) => n + 1);
  };

  const arms = index?.arms ?? [];
  const info = current?.recording;
  const recordedOn = useMemo(
    () => (info?.recorded_at ? info.recorded_at.slice(0, 10) : null),
    [info],
  );

  return (
    <section
      data-testid="run-browser"
      className="rounded-xl border border-court-rail bg-court-panel p-5"
    >
      <h2 className="font-display text-lg font-semibold text-court-gold">
        Recorded evaluation runs
      </h2>
      <p className="mt-1 max-w-4xl font-ui text-xs text-court-fg/60">
        Every scored case, run once in each of the five configurations. Choose a
        cell to replay that run: real model output from the evaluation, played
        back with no models called. Each cell gives ✓ where the answer matches the
        tribunal's (for a fictional case, the authored answer) and ✗ where it does
        not, then the answer given and the judge's confidence.
      </p>

      {loadError && (
        <p className="mt-3 font-ui text-xs text-court-crimson">{loadError}</p>
      )}

      {index && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse font-ui text-xs">
            <thead>
              <tr className="border-b border-court-rail text-left text-court-gold">
                <th className="py-2 pr-3 font-semibold">Case</th>
                <th className="px-2 py-2 font-semibold">Answer</th>
                {arms.map((a) => (
                  <th key={a.key} className="px-2 py-2 font-semibold" title={a.label}>
                    {a.letter} · {a.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {index.cases.map((c) => (
                <tr key={c.id} className="border-b border-court-rail/40">
                  <td className="py-1.5 pr-3 text-court-fg/85">
                    {c.title.split(" — ")[0]}
                    <span className="text-court-fg/40">
                      {c.synthetic ? " · fictional" : ` · ${c.court ?? ""} ${c.year ?? ""}`}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-court-fg/70">{short(c.truth)}</td>
                  {arms.map((a) => {
                    const cell = c.runs[a.key];
                    if (!cell) return <td key={a.key} />;
                    const active = selected?.caseId === c.id && selected.arm === a.key;
                    const playable = Boolean(cell.path);
                    return (
                      <td key={a.key} className="px-1 py-1">
                        <button
                          type="button"
                          data-testid={`cell-${c.id}-${a.key}`}
                          disabled={!playable}
                          onClick={() => void choose(c, a.key)}
                          title={
                            playable
                              ? `Replay ${a.label} on ${c.title}`
                              : "This run ended in an error and has no verdict to replay"
                          }
                          className={`w-full whitespace-nowrap rounded px-2 py-1 text-left tabular-nums transition ${
                            active
                              ? "bg-court-gold text-court-on-gold"
                              : cell.status !== "completed"
                                ? "cursor-not-allowed text-court-fg/30"
                                : cell.correct
                                  ? "text-court-fg/85 hover:bg-court-gold/15"
                                  : "text-court-crimson hover:bg-court-crimson/15"
                          }`}
                        >
                          {cellLabel(cell)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {index && (
        <div
          data-testid="recording-info"
          className="mt-4 flex flex-wrap items-center gap-3 border-t border-court-rail/60 pt-4 font-ui text-xs"
        >
          <span className="text-court-fg/80">
            {info ? (
              <>
                <span className="text-court-gold">
                  {info.arm_letter} · {info.arm_label}
                </span>{" "}
                on {info.case_title}
                {recordedOn ? ` · recorded ${recordedOn}` : ""}
              </>
            ) : (
              "Choose how to watch, then pick a run."
            )}
          </span>
          <span className="flex-1" />
          <div
            role="group"
            aria-label="Playback"
            className="flex overflow-hidden rounded border border-court-rail"
          >
            {(["play", "step"] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`mode-${m}`}
                aria-pressed={mode === m}
                onClick={() => switchMode(m)}
                className={`px-3 py-1.5 transition ${
                  mode === m
                    ? "bg-court-gold text-court-on-gold"
                    : "text-court-fg/70 hover:bg-court-rail/40"
                }`}
              >
                {m === "play" ? "Play" : "Step through"}
              </button>
            ))}
          </div>
          {mode === "step" && (
            <>
              <button
                type="button"
                data-testid="recording-step"
                onClick={replay.step}
                disabled={!current || replay.finished}
                className="rounded border border-court-gold/50 bg-court-gold/10 px-3 py-1.5 text-court-gold transition hover:bg-court-gold/20 disabled:opacity-40"
              >
                {replay.finished
                  ? "Done"
                  : replay.nextLabel
                    ? `Next: ${replay.nextLabel}`
                    : "Next step"}
              </button>
              <span className="tabular-nums text-court-fg/50">
                {replay.progress.applied} / {replay.progress.total}
              </span>
            </>
          )}
          <button
            type="button"
            data-testid="recording-skip"
            onClick={replay.finish}
            disabled={!current}
            className="rounded border border-court-gold/50 px-3 py-1.5 text-court-gold transition hover:bg-court-gold/15 disabled:opacity-40"
          >
            Show it all at once
          </button>
          <button
            type="button"
            data-testid="recording-replay"
            onClick={() => setCue((n) => n + 1)}
            disabled={!current}
            className="rounded border border-court-rail px-3 py-1.5 text-court-fg/70 transition hover:bg-court-rail/40 disabled:opacity-40"
          >
            Restart
          </button>
        </div>
      )}
    </section>
  );
}
