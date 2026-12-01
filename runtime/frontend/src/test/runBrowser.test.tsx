import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RecordedIndex, Recording } from "@/api/recorded";
import { replayEvents } from "@/api/replay";
import { DissentLog } from "@/components/dissent/DissentLog";
import { RunBrowser } from "@/components/layout/RunBrowser";
import { useCourtStore } from "@/store/courtStore";

/**
 * The static site's run browser: the grid comes from `runs/index.json`, and a
 * chosen run plays through the same replay path as the fixture, marked as a
 * recording rather than as the invented sample.
 */

const INDEX: RecordedIndex = {
  arms: [
    { key: "single_attacker", letter: "C", label: "Single attacker" },
    { key: "full_council", letter: "D", label: "Full council" },
    { key: "self_consistency", letter: "E", label: "Self-consistency" },
  ],
  cases: [
    {
      id: "icty_gotovina_knin",
      title: "Prosecutor v. Gotovina and Markač — artillery attacks on Krajina towns",
      court: "ICTY",
      year: 2012,
      synthetic: false,
      truth: "rejected",
      runs: {
        single_attacker: { status: "completed", predicted: "affirmed", correct: false, confidence: 0.78, path: "icty_gotovina_knin/single_attacker.json" },
        full_council: { status: "completed", predicted: "rejected", correct: true, confidence: 0.72, path: "icty_gotovina_knin/full_council.json" },
        self_consistency: { status: "error", predicted: null, correct: null, confidence: null },
      },
    },
  ],
};

const RECORDING: Recording = {
  recording: {
    case_id: "icty_gotovina_knin",
    case_title: "Prosecutor v. Gotovina and Markač",
    court: "ICTY",
    year: 2012,
    synthetic: false,
    arm: "full_council",
    arm_letter: "D",
    arm_label: "Full council",
    truth: "rejected",
    holding: "The Appeals Chamber reversed the finding.",
    predicted: "rejected",
    correct: true,
    confidence: 0.72,
    recorded_at: "2026-11-16T11:45:48+00:00",
  },
  // Real payload shapes: the fixture's events stand in for a recorded run.
  events: replayEvents,
};

function mockFetch() {
  const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => (url.endsWith("index.json") ? INDEX : RECORDING),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("run browser", () => {
  it("lays out each case against each arm, with the answer and confidence", async () => {
    mockFetch();
    render(<RunBrowser />);

    const council = await screen.findByTestId("cell-icty_gotovina_knin-full_council");
    expect(council).toHaveTextContent("✓ rej. 0.72");
    expect(screen.getByTestId("cell-icty_gotovina_knin-single_attacker")).toHaveTextContent(
      "✗ aff. 0.78",
    );
  });

  it("offers no replay for a run that ended in an error", async () => {
    mockFetch();
    render(<RunBrowser />);

    const errored = await screen.findByTestId("cell-icty_gotovina_knin-self_consistency");
    expect(errored).toHaveTextContent("error");
    expect(errored).toBeDisabled();
  });

  it("plays a chosen run to the verdict, marked as a recording", async () => {
    const fetchMock = mockFetch();
    render(
      <>
        <RunBrowser />
        <DissentLog />
      </>,
    );

    await userEvent.click(await screen.findByTestId("cell-icty_gotovina_knin-full_council"));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("runs/icty_gotovina_knin/full_council.json"),
    );

    // Watching is for people; the test reads it all at once.
    await userEvent.click(await screen.findByTestId("recording-skip"));

    await waitFor(() => expect(useCourtStore.getState().phase).toBe("adjourned"));
    const state = useCourtStore.getState();
    expect(state.recording?.arm_letter).toBe("D");
    expect(state.replayed).toBe(false);
    expect(state.turns).toHaveLength(8);

    // The record says it is a real recording, not the invented sample, and
    // offers no export: the static site has no API.
    const provenance = screen.getByTestId("recording-provenance");
    expect(within(provenance).getByText(/Holding:/)).toBeInTheDocument();
    expect(screen.queryByTestId("replay-provenance")).not.toBeInTheDocument();
    expect(screen.queryByText("Download Markdown")).not.toBeInTheDocument();
  });

  it("steps through a run one turn per press when asked to", async () => {
    mockFetch();
    render(<RunBrowser />);

    await userEvent.click(await screen.findByTestId("mode-step"));
    await userEvent.click(await screen.findByTestId("cell-icty_gotovina_knin-full_council"));

    // Nothing plays on its own in step mode.
    const next = await screen.findByTestId("recording-step");
    expect(useCourtStore.getState().turns).toHaveLength(0);

    await userEvent.click(next);
    expect(useCourtStore.getState().turns.map((t) => t.role)).toEqual(["presenter"]);
    expect(useCourtStore.getState().recording?.arm_letter).toBe("D");

    await userEvent.click(next);
    expect(useCourtStore.getState().turns.map((t) => t.role)).toEqual([
      "presenter",
      "attacker_doctrinal",
    ]);

    // And the rest at once, from wherever the steps had got to.
    await userEvent.click(screen.getByTestId("recording-skip"));
    expect(useCourtStore.getState().phase).toBe("adjourned");
    expect(useCourtStore.getState().turns).toHaveLength(8);
  });
});
