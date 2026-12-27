# Plugin development

## Development environment

The published plugin must remain compatible with Node.js 20+.
For local development, use a version of Node.js 22+ supported by the installed Stylelint version.
We recommend Node.js 24 to match CI.

Run TypeScript scripts directly with Node.js. Include `.ts` in relative TypeScript imports
and define internal aliases in the `imports` field of `package.json`.

If TypeScript cannot resolve `@morev/bem-stylelint-plugin` in `stylelint.config.ts`,
run `pnpm build` to generate the local package exports and declarations.

## Shared utilities

Before adding a utility, check `pnpm modules list` or narrow the list with `pnpm modules list selectors`.
Search alternatives together with `pnpm modules search interpolation placeholder`. Either word can match.
Use `pnpm modules show <name>` to inspect the signature, JSDoc, local types and tests.
Check `pnpm modules usages <name>` before changing a contract.

## Selecting checks

- Use `pnpm affected` for the whole branch, including uncommitted changes.
- Use `pnpm affected --base HEAD` for uncommitted changes only.
- Use `pnpm affected --file <path>` to inspect a file's potential impact independently of Git.

By default, the comparison starts at the merge base of `HEAD` and `origin/master`.
Use `--base <ref>` to compare against the merge base with another ref.
Check `pnpm affected --json` for the reasons behind a full run.

Tests follow source dependencies. For source changes, performance selection also compares
the emitted JavaScript. A comment edit can select tests and zero performance scenarios.
Changes to the performance runner can select all scenarios independently of rule tests.

Run `pnpm test:affected` to execute the selected tests and any listed type or package checks.
Use `pnpm test:affected --list` to preview the plan. The package check builds and installs a temporary consumer.

## Rule changes

- Add a regression test when behavior changes. If one rule's fix affects another rule, test them together.
- Update the examples in `<rule>.docs.md` to reflect the intended behavior.
- For changes to diagnostics or fixes, run `pnpm fixtures:check --affected`.
  Review changes to messages, ranges and fixed output, including the combined project diagnostics.

Run `pnpm docs:build` after changing documentation or its supporting components.

## Public API

Treat inferred types, editor completions and hover documentation as part of the public API.
When changing options or callbacks, check that the runtime schema, TypeScript types and documented
examples agree. Keep callback types specific to supported return values, even when the implementation
handles unexpected values defensively.

Test local options through `defineRules()` and shared options through `createDefineRules()`.
When adding support for shared separators, update `rulesWithSeparators` in
`src/create-define-rules/create-define-rules.ts` and check how global and local settings interact.

For changes to exports, declarations or bundling, check both ESM and CommonJS consumers.
Run `pnpm test:package` separately if `pnpm test:affected` did not already run it.

## Rule registration and metadata

Run `pnpm check:rules` after changing rules, schemas or fixture configurations.
It checks exports, generated files, documentation presence, shared separators and fixture coverage.

The generator discovers `src/rules/<rule>/<rule>.ts` automatically.
Update the explicit exports in `src/rules/index.ts` when adding, renaming or removing a rule.
Run `pnpm generate-meta` to refresh `src/modules/meta/__generated__/` and review the diff.

## Performance comparison

Run `pnpm perf --pr --base origin/master` to reproduce the PR comparison for runtime changes.
Use `pnpm perf --changed` to measure edited fixtures, or `pnpm fixtures:check` to verify all fixtures without timing them.

See [performance guidance](performance/AGENTS.md) before changing scenarios or interpreting results.

## Changelog

Write the `CHANGELOG.md` entry alongside each user-facing change.
Add the entry under `## Unreleased`. If the section is missing, create it above the latest release.
Use the appropriate subsection, such as `### Features` or `### Bug fixes`.
Explain what changed, who is affected and any action users need to take.
Include a short example when it makes the change clearer.
Link to the issue or PR if one already exists.

The release script replaces the `## Unreleased` heading with the version and date.
GitHub publishes the section contents as the release notes.
