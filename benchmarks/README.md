# Performance diagnostics

Local runs use the active Node.js version supported by the project's development dependencies.
To reproduce the CI environment, use the Node.js version in `benchmarks/.node-version` and pnpm 11.
Fetch the PR base before comparing a local checkout.

Run `pnpm exec vitest run benchmarks/lib/messages.test.mjs` to check fixture message signatures
and representative diagnostics against the source rules.

```sh
pnpm install --frozen-lockfile

pnpm bench --changed --base origin/master --list
pnpm bench --changed --base origin/master
pnpm bench --rule selector-pattern
pnpm bench --project
pnpm bench --all
```

All modes accept `--base <ref>` and default to `origin/master`. For an exact PR replay,
check out the candidate SHA from the report and pass its recorded base SHA.
The comparison starts at the merge base and includes staged, unstaged and untracked files in the candidate.
`pull_request` runs compare the target `master` commit with GitHub's test merge commit for the PR.
`--list` prints each selected workload and its reason without building or timing either revision.

## Selection

The selector bundles each rule entry in both revisions with the repository's TypeScript aliases.
It compares the retained JavaScript and input paths after tree-shaking.
A private helper therefore selects its rule, and shared helpers select their runtime consumers.
If any selected rule is enabled in the consumer project, both project measurements run once.
Changes to inputs, expected fixes and fixture configs select the workloads using them.
Shared benchmark or build changes and unresolved dependency graphs select the complete suite.

## Measurements

Each revision uses its built plugin. Both run the candidate's checked-in fixtures and protocol
on the same machine with the same Node.js runtime and the pinned Stylelint version.
The JSON report records the Node.js version under `environment.node`.
Each row gets a separate worker per revision, two warm-up rounds and seven timed samples per revision.
The first revision in each pair alternates between rounds.

- **Rule lint** runs Stylelint on an in-memory stylesheet with its consumer filename and syntax.
- **Rule fix** starts every sample with the original text. After timing, the runner checks the exact
  corrected text, applies fix again and checks that the result is identical.
- **Project warm** lints the CSS and SCSS files together in one Stylelint API call using the consumer config.
- **Project CLI** starts a fresh Node.js process for each sample. Its time includes startup,
  plugin loading, linting all project files and formatting the JSON report.

Lint results must match the expected files, messages and source ranges.
When the config and inputs are unchanged, each revision uses its own expected warnings and fixed text.
This keeps timings comparable across intentional diagnostic or autofix changes.
Both revisions use the candidate's expectations for new or edited inputs and configs.
The report shows medians, absolute and percentage deltas, and each revision's minimum and maximum sample.
An output mismatch or execution error marks the measurement as failed. Timing differences have no threshold.
A new workload without a baseline gets candidate samples and the status **not comparable**.
Comparisons against revisions that predate the harness can use an existing rule after its output passes validation.

Raw samples, selection reasons, revisions, working-tree fingerprint and environment are written to
`.tmp/benchmarks/report.json`. Use `--output <file>` to retain another run.
In **Actions → Performance diagnostics**, open a run to see its summary table
or download `performance-diagnostics` from **Artifacts** for the full JSON report.

On pushes to `master`, the **Build** workflow saves its packed plugin in the repository's Actions cache.
Benchmark runs reuse the package when the base SHA, OS, architecture, Node.js and pnpm versions match.
On a cache miss the runner builds the base from source. Both revisions are timed in every comparison.

## Changing a workload

Each rule has a standalone `stylelint.config.mjs`, a `scenarios.json` manifest and two inputs
under `fixtures/<rule>/`. The same config runs on the representative and stress stylesheets.
Both revisions load it from their own consumer directory with their own copy of the plugin.
Configure compatible options together and exercise their branches in the input stylesheets.
For example, an ignore list needs inputs that match and inputs that reach the rule's reporting path.

Use a named subdirectory with its own config, manifest and stylesheets for settings that need another run.
For example, open `no-grouped-entities/strict/representative.scss` to see the strict grouping diagnostics in the editor.
The two `order` configs exercise BEM families and flat groups, including selector-list ordering,
conditional spacing, callbacks and sorting by dimension. The single `selector-variable-pattern` config
exercises exact names, regular expressions and skipped variables through its resolver.

In the manifest, set `input` to the stylesheet path relative to the manifest, such as `stress.scss`.
Set `filename` when the consumer path matters to the rule.
Record expected lint messages and source ranges in `warnings`.
For every scenario of a fixable rule, set `fixed` to the expected stylesheet, such as `stress.fixed.scss`.
Its input must produce a real edit. The runner checks the exact output and runs the fixer again to verify idempotence.
If some warnings remain after autofix, list them in `fixedWarnings`. The runner checks them on both fix runs.

The consumer project has its own stylesheets, Stylelint configuration and per-file expectations under `project/`.
The catalog, product card and filters combine selector variables, sibling controls and responsive layouts.
The room gallery, booking calendar and registration list cover range selection, shared Sass controls,
and flat CSS for a table that switches to cards in a narrow container.
The project also includes a pinned sample from
[MorevM/svg-icon-performance-benchmark (MIT)](https://github.com/MorevM/svg-icon-performance-benchmark/tree/8d89ad2c9a1e854bc96d58e8a43f70493e033368/src).
The component and page styles are copied verbatim, including the navigation and results table.
The layout sample keeps the BEM block, and `variables.css` contains the global custom properties.
The benchmark runs all plugin rules with BEM naming, selector-variable and block-property settings
adapted from the v10 Stylelint config. Layout blocks keep the source project's geometry exceptions.
The ordering policy ranks contextual states and named media queries and sorts BEM elements by name.
Every enabled project rule reports at least one diagnostic across the corpus.
Keep the expected diagnostics and fixes under review when changing the inputs or rule behavior.
