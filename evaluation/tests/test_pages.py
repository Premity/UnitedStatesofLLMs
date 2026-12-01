"""Tests for the static site's replays of the recorded evaluation runs."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from harness.pages import ARMS, build, load_results, to_events


@pytest.fixture(scope="module")
def site(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    out = tmp_path_factory.mktemp("runs")
    return out, build(out)


def test_publishes_exactly_the_scored_cases(site: tuple[Path, dict]) -> None:
    # The 18 cases every report is computed over; the stretch cases that do
    # not count stay out, as they stay out of the reports.
    _, index = site
    ids = {c["id"] for c in index["cases"]}
    assert len(ids) == 18
    assert not any("martic" in i or "strugar" in i for i in ids)


def test_every_case_has_all_five_arms(site: tuple[Path, dict]) -> None:
    _, index = site
    arms = [a[0] for a in ARMS]
    for case in index["cases"]:
        assert sorted(case["runs"]) == sorted(arms), case["id"]


def test_an_errored_run_is_listed_but_not_replayed(site: tuple[Path, dict]) -> None:
    # Arm E failed on three cases. The grid shows the gap; there is no verdict
    # to replay, so no file is written for it.
    out, index = site
    errors = [
        (c["id"], arm)
        for c in index["cases"]
        for arm, r in c["runs"].items()
        if r["status"] != "completed"
    ]
    assert len(errors) == 3
    assert {arm for _, arm in errors} == {"self_consistency"}
    for case_id, arm in errors:
        assert not (out / case_id / f"{arm}.json").exists()


def test_no_corpus_text_is_published(site: tuple[Path, dict]) -> None:
    # The committed results had their corpus text removed; the replays must
    # not reintroduce any.
    out, _ = site
    for path in out.rglob("*.json"):
        assert "corpus_text" not in path.read_text(encoding="utf-8"), path


def test_fictional_cases_are_marked_by_their_hyp_prefix(site: tuple[Path, dict]) -> None:
    _, index = site
    fictional = {c["id"] for c in index["cases"] if c["synthetic"]}
    assert fictional == {c["id"] for c in index["cases"] if c["id"].startswith("hyp_")}
    assert len(fictional) == 5


def test_events_follow_the_live_stream_order() -> None:
    result = next(
        r for r in load_results() if r["arm"] == "full_council" and r["status"] == "completed"
    )
    events = to_events(result)
    kinds = [e["event"] for e in events]

    assert kinds[0] == "start"
    assert events[0]["config"] == {"question": result["question"], "facts": result["facts"]}
    assert kinds[-2:] == ["verdict", "done"]
    assert kinds.count("turn") == len(result["turns"])

    # Both attackers are announced before either turn lands, as in the live
    # stream, where they run in parallel.
    first_doctrinal = next(
        i
        for i, e in enumerate(events)
        if e["event"] == "turn" and e["data"]["role"] == "attacker_doctrinal"
    )
    announced = [
        e["data"]["role"]
        for e in events[first_doctrinal - 2 : first_doctrinal]
        if e["event"] == "role_started"
    ]
    assert announced == ["attacker_doctrinal", "attacker_evidentiary"]


def test_raw_arm_has_no_retrieval_step() -> None:
    # Arm A retrieves nothing, so the clerk is never shown working.
    result = next(r for r in load_results() if r["arm"] == "raw")
    roles = [e["data"]["role"] for e in to_events(result) if e["event"] == "role_started"]
    assert "retriever" not in roles


def test_replay_files_carry_their_provenance(site: tuple[Path, dict]) -> None:
    out, index = site
    case = next(c for c in index["cases"] if c["id"] == "icty_gotovina_knin")
    payload = json.loads((out / case["runs"]["full_council"]["path"]).read_text(encoding="utf-8"))
    rec = payload["recording"]
    assert (rec["arm_letter"], rec["truth"], rec["predicted"], rec["correct"]) == (
        "D",
        "rejected",
        "rejected",
        True,
    )
