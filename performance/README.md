# Performance comparison

Compare the built plugin at two Git revisions using the same CSS and SCSS inputs.
Rule scenarios measure linting and autofixing. Project scenarios measure a warm API call
and a fresh CLI process, including startup.

## Run locally

| Command                             | What it measures                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm perf --changed`               | Workloads affected by code, fixture or configuration changes                     |
| `pnpm perf --pr`                    | Both project runs and rules whose runtime code changed, including shared helpers |
| `pnpm perf --rule selector-pattern` | All scenarios for one rule                                                       |
| `pnpm perf --project`               | Both project runs                                                                |
| `pnpm perf --all`                   | The full suite                                                                   |

The baseline defaults to the merge base of `HEAD` and `origin/master`. The candidate includes
uncommitted changes. Use `--base <ref>` to choose another base or `--list` to preview the selection.

## Read the report

Base and candidate columns show median milliseconds per call. **Paired change** shows the median
of the differences within each pair. A positive value means the candidate took longer.

If at least 6 of 8 pairs differ by more than **both 1 ms and 10%** in the same direction, the runner
measures 15 fresh pairs. A **slower** or **faster** label requires that difference in at least 75%
of each launch order (6/8 base-first and 6/7 candidate-first, or vice versa).
For shifts of up to 1 ms, the table notes when every pair moves in one direction and the median
percentage change exceeds 10% in magnitude.

PRs run `--pr` and publish the table in a comment and the Actions summary. Local runs save raw
samples to `.tmp/performance/report.json`. Use `--output <file>` to keep a separate report.

## Calibration and fixtures

Run `pnpm perf:calibrate` to check an identical-code comparison and a deliberate slowdown.
Use `--trials 20` to repeat the identical-code control when evaluating the protocol.

Each rule's representative and stress inputs live under `fixtures/<rule>/` alongside its config and
`scenarios.json`. Record expected warnings and source ranges there, plus the expected output for
fixable scenarios. The runner checks diagnostics, fixes and second-fix idempotence outside the timer.
Use `"fixed": false` when a fixable rule must leave a scenario unchanged. The runner checks the
source and warnings under `--fix` outside the timer. Each fixable rule still needs a real edit.
The combined project inputs and their expected diagnostics live under `project/`.
