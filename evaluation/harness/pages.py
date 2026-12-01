"""Turn the committed evaluation results into replays for the static site.

Every result under ``evaluation/results/`` already holds what a live debate
streams: each turn with its arguments, objections, rulings and citation
statuses, and the final verdict. This module re-sequences them into the event
list the frontend's replay plays (the same shape as
``runtime/frontend/src/fixtures/sample-run.json``), so a recorded run can be
watched in the courtroom with no backend and no models.

Only the scored runs are published: the two directories the reports cover.
``stretch-not-counted/`` stays out, as it stays out of every report.

The results carry no corpus text -- it was removed before they were
committed -- and nothing here adds any back.

    uv run python -m harness.pages --out runtime/frontend/public/runs
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path
from typing import Any

RESULTS_ROOT = Path(__file__).resolve().parents[1] / "results"

#: The result directories the reports are computed from, and so the only ones
#: published.
SCORED_DIRS = ("scored-run", "extended-run")

#: Arms in ladder order, with the short label the grid shows.
ARMS: tuple[tuple[str, str, str], ...] = (
    ("raw", "A", "Raw"),
    ("rag", "B", "RAG"),
    ("single_attacker", "C", "Single attacker"),
    ("full_council", "D", "Full council"),
    ("self_consistency", "E", "Self-consistency"),
)

ATTACKERS = {"attacker_doctrinal", "attacker_evidentiary"}


def to_events(result: dict[str, Any]) -> list[dict[str, Any]]:
    """Sequence one result's turns as the SSE events a live run would send.

    A ``role_started`` precedes each turn, as the graph announces each task.
    The two attackers run in parallel, so both are announced before either
    turn lands, matching the live stream. Only the final verdict is recorded
    in a result, so it is emitted once, after the last turn.
    """
    run_id = result["run_id"]
    events: list[dict[str, Any]] = [
        {
            "event": "start",
            "data": {"run_id": run_id},
            "config": {"question": result["question"], "facts": result["facts"]},
        }
    ]
    if result.get("context"):
        events.append({"event": "role_started", "data": {"role": "retriever", "round": 0}})

    turns = result.get("turns") or []
    i = 0
    while i < len(turns):
        turn = turns[i]
        round_index = turn["round_number"] - 1
        if turn["role"] in ATTACKERS:
            group = [turn]
            while (
                i + len(group) < len(turns)
                and turns[i + len(group)]["role"] in ATTACKERS
                and turns[i + len(group)]["round_number"] == turn["round_number"]
            ):
                group.append(turns[i + len(group)])
            for t in group:
                events.append(
                    {"event": "role_started", "data": {"role": t["role"], "round": round_index}}
                )
            events.extend({"event": "turn", "data": t} for t in group)
            i += len(group)
            continue
        events.append(
            {"event": "role_started", "data": {"role": turn["role"], "round": round_index}}
        )
        events.append({"event": "turn", "data": turn})
        i += 1

    if result.get("verdict"):
        events.append({"event": "verdict", "data": result["verdict"]})
    events.append({"event": "done", "data": {"run_id": run_id, "status": result["status"]}})
    return events


def recording(result: dict[str, Any]) -> dict[str, Any]:
    """What the page says about where a replay came from."""
    letter, label = next((a[1], a[2]) for a in ARMS if a[0] == result["arm"])
    return {
        "case_id": result["case_id"],
        "case_title": result["case_title"],
        "court": result.get("court"),
        "year": result.get("year"),
        # Fictional cases are the `hyp_` ones. A result's own `synthetic` flag
        # marks a run made with the mock judge, so it is not used here.
        "synthetic": result["case_id"].startswith("hyp_"),
        "arm": result["arm"],
        "arm_letter": letter,
        "arm_label": label,
        "truth": result["ground_truth_outcome"],
        "holding": result.get("holding"),
        "predicted": result.get("predicted_outcome"),
        "correct": result.get("outcome_correct"),
        "confidence": result.get("confidence"),
        "recorded_at": result.get("timestamp"),
    }


def load_results(root: Path = RESULTS_ROOT) -> list[dict[str, Any]]:
    """Every scored result, from the directories the reports cover."""
    results = []
    for name in SCORED_DIRS:
        for path in sorted((root / name).glob("*/*.json")):
            results.append(json.loads(path.read_text(encoding="utf-8")))
    return results


def build(out_dir: Path, root: Path = RESULTS_ROOT) -> dict[str, Any]:
    """Write one replay per completed run and an index of every case and arm.

    A run that ended in an error is listed in the index, so the grid shows the
    gap, but gets no replay: it has no verdict to play to.
    """
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    cases: dict[str, dict[str, Any]] = {}
    for result in load_results(root):
        rec = recording(result)
        case = cases.setdefault(
            result["case_id"],
            {
                "id": result["case_id"],
                "title": result["case_title"],
                "court": rec["court"],
                "year": rec["year"],
                "synthetic": rec["synthetic"],
                "truth": rec["truth"],
                "runs": {},
            },
        )
        entry: dict[str, Any] = {
            "status": result["status"],
            "predicted": rec["predicted"],
            "correct": rec["correct"],
            "confidence": rec["confidence"],
        }
        if result["status"] == "completed":
            rel = f"{result['case_id']}/{result['arm']}.json"
            target = out_dir / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            payload = {"recording": rec, "events": to_events(result)}
            target.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            entry["path"] = rel
        case["runs"][result["arm"]] = entry

    ordered = sorted(cases.values(), key=lambda c: (c["synthetic"], c["title"].lower()))
    index = {
        "arms": [{"key": k, "letter": letter, "label": label} for k, letter, label in ARMS],
        "cases": ordered,
    }
    (out_dir / "index.json").write_text(
        json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    return index


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, required=True, help="directory to write into")
    args = parser.parse_args()
    index = build(args.out)
    runs = sum(1 for c in index["cases"] for r in c["runs"].values() if "path" in r)
    print(f"Wrote {runs} replays for {len(index['cases'])} cases to {args.out}")


if __name__ == "__main__":
    main()
