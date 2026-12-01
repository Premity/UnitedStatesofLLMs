import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { recorded } from "@/api/recorded";
import type { RecordedCase, RecordedCell, RecordedIndex, Recording } from "@/api/recorded";
import { applyEvent, replayDebate } from "@/api/replay";
import type { ReplaySink } from "@/api/replay";
import { FLOURISH_MS, headlineObjection } from "@/components/courtroom/ObjectionFlourish";
import { useCourtStore } from "@/store/courtStore";
import type { Turn } from "@/types";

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
  const [playing, setPlaying] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const { startRun, addTurn, roleStarted, setVerdict, setError, showFlourish, reset } =
    useCourtStore();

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

  // Navigating away mid-replay must not leave the loop writing into the store.
  useEffect(() => () => abortRef.current?.abort(), []);

  /** A sink that marks the run as a recording, so the record says what it is. */
  const makeSink = useCallback(
    (rec: Recording, { flourish }: { flourish: boolean }): ReplaySink => ({
      startRun: (runId, config) =>
        startRun(runId, { recording: rec.recording, ...config }),
      roleStarted,
      setVerdict,
      setError,
      addTurn: (turn: Turn) => {
        addTurn(turn);
        if (!flourish) return;
        const headline = headlineObjection(turn.objections);
        if (headline) {
          showFlourish(headline);
          window.setTimeout(() => showFlourish(null), FLOURISH_MS);
        }
      },
    }),
    [addTurn, roleStarted, setError, setVerdict, showFlourish, startRun],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPlaying(false);
  }, []);

  const play = useCallback(
    async (rec: Recording) => {
      stop();
      reset();
      const controller = new AbortController();
      abortRef.current = controller;
      setPlaying(true);
      try {
        await replayDebate(makeSink(rec, { flourish: true }), {
          events: rec.events,
          signal: controller.signal,
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setPlaying(false);
        }
      }
    },
    [makeSink, reset, stop],
  );

  /** Show the whole run at once, for reading rather than watching. */
  const skipToEnd = useCallback(() => {
    if (!current) return;
    stop();
    reset();
    showFlourish(null);
    const sink = makeSink(current, { flourish: false });
    for (const event of current.events) {
      if (!applyEvent(sink, event)) break;
    }
  }, [current, makeSink, reset, showFlourish, stop]);

  const choose = useCallback(
    async (c: RecordedCase, arm: string) => {
      const cell = c.runs[arm];
      if (!cell?.path) return;
      setSelected({ caseId: c.id, arm });
      try {
        const rec = await recorded.run(cell.path);
        setCurrent(rec);
        void play(rec);
      } catch (e) {
        setLoadError((e as Error).message);
      }
    },
    [play],
  );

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

      {info && (
        <div
          data-testid="recording-info"
          className="mt-4 flex flex-wrap items-center gap-3 border-t border-court-rail/60 pt-4 font-ui text-xs"
        >
          <span className="text-court-fg/80">
            <span className="text-court-gold">
              {info.arm_letter} · {info.arm_label}
            </span>{" "}
            on {info.case_title}
            {recordedOn ? ` · recorded ${recordedOn}` : ""}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            data-testid="recording-skip"
            onClick={skipToEnd}
            className="rounded border border-court-gold/50 px-3 py-1.5 text-court-gold transition hover:bg-court-gold/15"
          >
            {playing ? "Skip to the verdict" : "Show it all at once"}
          </button>
          <button
            type="button"
            data-testid="recording-replay"
            onClick={() => current && void play(current)}
            className="rounded border border-court-rail px-3 py-1.5 text-court-fg/70 transition hover:bg-court-rail/40"
          >
            Replay from the start
          </button>
        </div>
      )}
    </section>
  );
}
