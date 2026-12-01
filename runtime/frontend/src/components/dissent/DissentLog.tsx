import { api } from "@/api/client";
import { useCourtStore } from "@/store/courtStore";
import type { Objection } from "@/types";

import { CitationChip } from "@/components/citations/CitationChip";
import { Confidence } from "@/components/dissent/Confidence";

/**
 * The record.
 *
 * Deliberately sober where the courtroom is loud: this is the part someone
 * hands to a supervisor, so it reads as a document — parchment ground, serif
 * body, numbered entries. The dissent is the headline output of the whole
 * system, so it gets the most room.
 */
export function DissentLog() {
  const { verdict, runId, turns, replayed, recording, question, facts } = useCourtStore();

  if (!verdict) {
    return (
      <aside
        aria-label="Dissent log"
        className="rounded-xl border border-record-rule bg-record-paper/95 p-8 text-center"
      >
        <p className="font-record italic text-record-margin">
          The dissent log appears once the court has ruled.
        </p>
      </aside>
    );
  }

  const roundOf = new Map(
    turns.flatMap((t) => t.objections.map((o) => [o.id, t.round_number])),
  );
  const rounds = turns.reduce((n, t) => Math.max(n, t.round_number), 0);

  const allArguments = turns.flatMap((t) => t.arguments);
  const surviving = allArguments.filter((a) =>
    verdict.surviving_argument_ids.includes(a.id),
  );

  return (
    <aside
      aria-label="Dissent log"
      className="rounded-xl border border-record-rule bg-record-paper text-record-ink shadow-lg"
    >
      <header className="border-b border-record-rule px-8 py-6">
        <h2 className="font-display text-2xl font-bold">Dissent Log</h2>
        {runId && (
          <p className="mt-1 font-ui text-xs text-record-margin">
            Run {runId}
            {/* How much challenge the holding survived is part of the record:
                without it a two-round debate reads exactly like a one-round
                one. */}
            {rounds > 0 &&
              ` · ${rounds} ${rounds === 1 ? "round" : "rounds"}`}
          </p>
        )}

        {/* The record is the part that leaves the screen, so a fixture-derived
            one says so plainly rather than in a tooltip. */}
        {replayed && (
          <p
            data-testid="replay-provenance"
            className="mt-3 rounded border border-court-crimson/30 bg-court-crimson/5 px-3 py-2 font-ui text-xs text-court-crimson"
          >
            Recorded sample — no models were consulted. Not a real proceeding.
          </p>
        )}

        {/* A recorded evaluation run is real output, so it says so, and sets
            the answer it gave beside the one it was scored against. */}
        {recording && (
          <p
            data-testid="recording-provenance"
            className="mt-3 rounded border border-record-rule bg-record-rule/30 px-3 py-2 font-ui text-xs text-record-ink"
          >
            Recorded evaluation run, replayed: arm {recording.arm_letter} (
            {recording.arm_label})
            {recording.recorded_at ? `, ${recording.recorded_at.slice(0, 10)}` : ""}.
            Answer given: {recording.predicted ?? "none"}; scored against:{" "}
            {recording.truth}
            {recording.correct == null ? "." : recording.correct ? " (correct)." : " (wrong)."}
            {recording.holding && (
              <span className="mt-1 block text-record-margin">
                {recording.synthetic ? "Authored answer: " : "Holding: "}
                {recording.holding}
              </span>
            )}
          </p>
        )}

        {/* The static site has no API to export from. */}
        {runId && !recording && (
          <div className="mt-4 flex gap-2">
            <a
              href={api.exportMarkdownUrl(runId)}
              className="rounded border border-record-margin/40 px-3 py-1.5 font-ui text-xs transition hover:bg-record-ink hover:text-record-paper"
            >
              Download Markdown
            </a>
            <a
              href={api.exportHtmlUrl(runId)}
              className="rounded border border-record-margin/40 px-3 py-1.5 font-ui text-xs transition hover:bg-record-ink hover:text-record-paper"
            >
              Download for print
            </a>
          </div>
        )}
      </header>

      <div className="space-y-8 px-8 py-6">
        {/* The export has carried the question from the start; the screen did
            not, so a holding could be read with no sight of what was asked. */}
        {question && (
          <section>
            <h3 className="font-display text-lg font-semibold">Question</h3>
            <p className="mt-2 font-record leading-relaxed">{question}</p>

            {facts && (
              <>
                <h4 className="mt-4 font-ui text-xs uppercase tracking-wider text-record-margin">
                  Facts as given
                </h4>
                <p className="mt-1 font-record text-sm leading-relaxed text-record-ink/80">
                  {facts}
                </p>
              </>
            )}
          </section>
        )}

        <section>
          <h3 className="font-display text-lg font-semibold">Holding</h3>
          <p className="mt-2 font-record leading-relaxed">{verdict.conclusion}</p>

          <Confidence verdict={verdict} />

          <p className="mt-4 font-record leading-relaxed">{verdict.reasoning}</p>
        </section>

        {surviving.length > 0 && (
          <section>
            <h3 className="font-display text-lg font-semibold">
              Surviving arguments
            </h3>
            <ol className="mt-3 space-y-4">
              {surviving.map((arg) => (
                <li key={arg.id} className="border-l-2 border-record-rule pl-4">
                  <p className="font-record font-semibold">{arg.claim}</p>
                  <p className="mt-1 font-record text-sm leading-relaxed">
                    {arg.reasoning}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {arg.resolved_citations.map((rc, i) => (
                      <CitationChip key={i} resolved={rc} />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section>
          <h3 className="font-display text-lg font-semibold">
            Dissent — objections overruled
          </h3>

          {verdict.dissent.length === 0 ? (
            <p className="mt-2 font-record italic text-record-margin">
              No objections were overruled.
            </p>
          ) : (
            <>
              <p className="mt-2 font-record text-sm text-record-margin">
                Challenges raised and rejected, recorded so the holding can be
                reviewed against the arguments it had to survive.
              </p>
              <ol className="mt-4 space-y-6">
                {verdict.dissent.map((obj) => (
                  <DissentEntry
                    key={obj.id}
                    objection={obj}
                    round={roundOf.get(obj.id)}
                  />
                ))}
              </ol>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}

const RAISER_LABEL: Record<string, string> = {
  attacker_doctrinal: "Doctrinal Counsel",
  attacker_evidentiary: "Evidentiary Counsel",
};

/**
 * How counsel rated the objection the court went on to overrule.
 *
 * The sharpest thing a dissent log can record: an objection its author called
 * fatal, rejected by the bench. Stated as counsel's own claim, because that is
 * what it is -- self-reported and advisory, never a finding of the court.
 *
 * Absent on runs recorded before the field existed, and on a model that did
 * not rate one. Nothing is shown then, rather than a guess.
 */
const SEVERITY_LABEL: Record<string, { label: string; title: string }> = {
  fatal: {
    label: "Counsel: fatal",
    title: "Counsel rated this objection fatal — if sustained, the argument fails entirely.",
  },
  material: {
    label: "Counsel: material",
    title:
      "Counsel rated this objection material — the argument survives but must be narrowed.",
  },
  minor: {
    label: "Counsel: minor",
    title:
      "Counsel rated this objection minor — worth recording, but the argument stands as put.",
  },
};

function DissentEntry({
  objection,
  round,
}: {
  objection: Objection;
  /** The round it was raised in, where the debate ran to more than one. */
  round?: number;
}) {
  const severity = objection.severity
    ? SEVERITY_LABEL[objection.severity]
    : undefined;

  return (
    <li className="border-l-2 border-court-crimson/50 pl-4">
      <p className="font-record font-semibold">{objection.ground}</p>
      <p className="mt-0.5 font-ui text-xs uppercase tracking-wider text-record-margin">
        {RAISER_LABEL[objection.raised_by] ?? objection.raised_by}
        {round !== undefined && ` · Round ${round}`}
        {severity && (
          <>
            {" · "}
            <span data-testid="dissent-severity" title={severity.title}>
              {severity.label}
            </span>
          </>
        )}
      </p>

      <p className="mt-2 font-record text-sm leading-relaxed">
        {objection.reasoning}
      </p>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {objection.resolved_citations.map((rc, i) => (
          <CitationChip key={i} resolved={rc} />
        ))}
      </div>

      {objection.disposition_reasoning && (
        <div className="mt-3 rounded bg-record-ink/5 p-3">
          <span className="font-ui text-[11px] uppercase tracking-wider text-record-margin">
            Overruled because
          </span>
          <p className="mt-1 font-record text-sm leading-relaxed">
            {objection.disposition_reasoning}
          </p>
        </div>
      )}
    </li>
  );
}
