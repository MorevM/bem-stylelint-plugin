# Performance comparison

Run commands from the repository root.
Use `pnpm perf --changed --list` to preview the selected scenarios before measuring them.

## Comparing revisions

Keep the input and configuration of existing scenarios stable when expected diagnostics change.
With identical inputs, the runner checks each revision against its own expectations.
If an existing scenario's input or configuration changes, the runner checks both revisions
against the new expectations. Add a separate scenario when the new example requires new behavior.

## Interpreting results

Report the workload and absolute timings alongside percentages.
Treat a slowdown as a reason to investigate its impact, without automatically blocking a merge.
See [Performance comparison](README.md) for the measurement and confirmation criteria.
