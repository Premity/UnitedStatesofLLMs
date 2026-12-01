# Eighteen cases: the scored run plus the extended tier

The extended tier ran from 2026-11-22 to 2026-11-24. Together with the scored
run (#26; [write-up.md](write-up.md)), 18 cases are scored. The numbers are in
[evaluation-report-eighteen-cases.md](evaluation-report-eighteen-cases.md).
The result files behind it are in
[`evaluation/results/scored-run/`](../results/scored-run/) (four cases) and
[`evaluation/results/extended-run/`](../results/extended-run/) (fourteen).

**This is a demonstration, not a statistical result.** The report prints 95%
intervals, and every arm's interval overlaps every other's. Each case ran
once. The limits are listed in full under [Limits](#limits).

---

## What was run

All five arms (`docs/evaluation.md`) on every case, on the frozen settings
(ADR 0009, settings fingerprint `df941348ab17`):

- presenter `groq/openai/gpt-oss-120b`
- doctrinal attacker `groq/qwen/qwen3.8-27b`
- evidentiary attacker `groq/openai/gpt-oss-20b`
- judge `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`
- prompt set `8205576bb484`, embedding `BAAI/bge-large-en-v1.5`
- citation index `8ffefb5a30ab` (24 instruments, 3,482 locators)

| Arm | What it is |
| --- | --- |
| A `raw` | The presenter argues from the facts alone, then the judge rules. No retrieval. |
| B `rag` | As A, with retrieved treaty and case-law context. |
| C `single_attacker` | B plus the doctrinal attacker, up to 2 rounds. |
| D `full_council` | C plus the evidentiary attacker, up to 2 rounds. |
| E `self_consistency` | B, with the presenter sampled several times and one judge call. |

The eighteen cases (`evaluation/cases/dev/`; ADR 0012, amended):
- the three core cases and the stretch case Mrkšić, from the scored run;
- all fourteen extended cases, five of them fictional (`hyp_`) with an
  authored ground truth.

The extended cases were added after the prompts and settings were frozen. They
played no part in tuning, unlike the scored run's cases.

Two stretch cases, Martić and Strugar, were run and are **not counted**; see
[Two stretch cases not counted](#two-stretch-cases-not-counted).

The extended tier was run with `scripts/eval_rotate.py`, which spreads the run
across several accounts' API keys (`docs/runbook-evaluation.md`). Each case
was resumed from the arm that failed, so a finished arm never ran twice.

---

## Results

| Arm | Completed | Accuracy | Brier | ECE | Overconfidence | Fabrication rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A raw | 18 | 0.667 | 0.208 | 0.142 | 0.107 | N/A |
| B rag | 18 | 0.667 | 0.223 | 0.187 | 0.150 | 0.000 |
| C single attacker | 18 | 0.722 | 0.194 | 0.144 | 0.087 | 0.008 |
| D full council | 18 | 0.667 | 0.191 | 0.187 | 0.111 | 0.036 |
| E self-consistency | 15 | 0.533 | 0.254 | 0.325 | 0.288 | 0.042 |

| Arm | Adjudicated accuracy | Fictional accuracy |
| --- | ---: | ---: |
| A raw | 0.615 (n=13) | 0.800 (n=5) |
| B rag | 0.615 (n=13) | 0.800 (n=5) |
| C single attacker | 0.692 (n=13) | 0.800 (n=5) |
| D full council | 0.615 (n=13) | 0.800 (n=5) |
| E self-consistency | 0.400 (n=10) | 0.800 (n=5) |

Intervals, misquote rates and the per-case table are in the report.

**Dissent log.** Under the full council, the judge overruled 14 objections the
attackers rated fatal and sustained 65. Under the single attacker it overruled
1 and sustained 21. Attacker independence, measured on the 16 runs where both
attackers objected, was 0.896.

### Arm E's three errors

Arm E failed on Nuclear Weapons, Halilović and Bošković. Each time, one
request was over the 8,000-tokens-per-minute cap on Groq's free tier, and it
was over on all three tries. Every free key has the same cap, so a rerun fails
the same way. Changing the model or the retrieval to make the request fit
would break the frozen settings, so the three arms are recorded as errors.
E's figures are over the 15 cases it completed.

---

## What the results show

- **No arm is clearly best.**
  - The single attacker has the highest accuracy (0.722) and the least
    overconfidence (0.087).
  - A, B and D are tied at 0.667.
  - D has the lowest Brier score, but only narrowly: 0.191 against C's
    0.194.
  - Self-consistency is worst on accuracy (0.533) and on calibration (ECE
    0.325).
- **The full council is the only arm right on Gotovina and Orić.** Both are
  contested cases where the truth is `rejected`; every other arm said
  `affirmed`.
- **The full council hedges on clear cases.** On Norman, Wall and Bošković
  it answered `indeterminate` where the truth is `affirmed` and A, B and C
  were right. Two attackers seem to push the judge toward caution, which
  costs it on settled questions. These three cases are what bring D level
  with A and B.
- **Croatia v. Serbia:** only the two arms with attackers, C and D, reached
  `rejected`. A, B and E answered `indeterminate` at 0.55.
- **Every arm was wrong on Bemba, Prlić and `hyp_cluster_shared_control`.**
  - Bemba and Prlić are appeals that reversed the Trial Chamber's finding.
    Every arm predicted the trial outcome.
  - The cluster case is fictional, with an authored `indeterminate`. Every
    arm took a side, and the full council took the opposite side from the
    others.
- **Fictional cases score the same for every arm:** 0.800, four of five. The
  only miss is the cluster case, so every difference between arms comes from
  the adjudicated cases, where recalling the judgment can help.
- **Run-to-run variance is real.** Prlić first ran on facts that a review
  then corrected. On that run the full council was the only arm right
  (`rejected`, 0.70). On the corrected facts it said `affirmed`, 0.78. Only
  the corrected run is counted. With one run per case, a single disagreement
  between arms is weak evidence.

---

## Two stretch cases not counted

A stretch case counts only once all five arms have completed on it
(ADR 0012). Martić and Strugar were run on the same settings on 2026-11-24,
and neither completed:

| Case | Truth | A raw | B rag | C single | D council | E self-cons. |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| `icty_martic_zagreb` | affirmed | ✓ aff 0.88 | ✓ aff 0.95 | ✓ aff 0.88 | error | error |
| `icty_strugar_dubrovnik` | affirmed | ✓ aff 0.70 | ✓ aff 0.85 | error | error | error |

Every error was the same Groq request-size cap as above, on all three tries.
E failed on both because it needs D's result. These ten results are in
[`evaluation/results/stretch-not-counted/`](../results/stretch-not-counted/).
They are in no report and change no number above.

---

## Limits

- **Eighteen cases, one run each.** The intervals overlap for every arm, and
  Prlić shows that a single case can flip between runs.
- **Well-known judgments.** The facts don't name the accused, but places and
  dates identify every real case, so a model may recall the outcome rather
  than reason to it. The fictional cases exist to test this; there are only
  five.
- **The roster.** The presenter is `gpt-oss-120b`, not the Magistral the
  design named (ADR 0009); Magistral never ran. The presenter and the
  evidentiary attacker share the `gpt-oss` family, so the four roles span
  three model families, not four.
- **Request size.** Groq's free-tier cap on a single request cost arm E three
  cases and took two stretch cases out entirely. The longest cases are the
  ones affected.
- **Reasoning overlap is not scored** (#27). The report shows "not scored"
  for that column. Every figure here is about the outcome reached, not
  whether the reasoning matched the tribunal's.
- **No held-out set.** All cases are dev cases (ADR 0012).
- **Unverified fact:** the Prlić facts give 9 November 1993 as the date the
  Old Bridge collapsed. This has not been checked against the Trial
  Judgement.

The scored run's write-up lists further limits that apply here too: the
unindexed Rome Statute amendments, the consolidated Rome Statute text, the
shared 2-round ceiling for C and D, and arm E's rescoring.

---

## The artifacts

Each result folder holds `<arm>/<case>.json` as the harness wrote it, with two
changes:
- **Corpus text is removed**, as for the scored run (ADR 0014).
- **Groq organisation IDs are redacted** to `org_[redacted]` in error
  messages.

To rebuild the eighteen-case report, put both folders' results in one folder
and run the report on it:

```bash
mkdir -p /tmp/eighteen && cp -r evaluation/results/scored-run/* /tmp/eighteen/
for arm in raw rag single_attacker full_council self_consistency; do
  cp evaluation/results/extended-run/$arm/*.json /tmp/eighteen/$arm/
done
uv run python -m metrics.report --results-dir /tmp/eighteen \
  --output evaluation/reports/evaluation-report-eighteen-cases.md
```
