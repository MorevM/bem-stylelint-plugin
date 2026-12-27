# Contribution Guidelines

[На русском языке → CONTRIBUTING_RU.md](https://github.com/MorevM/bem-stylelint-plugin/blob/master/.github/CONTRIBUTING_RU.md)

Thank you for considering contributing to this project! 👏

Contributions are welcome in many forms - from documentation tweaks to new Stylelint rules. \
This guide will help you get started smoothly.

---

## 🏳️ Language

Use English whenever possible. \
Russian is acceptable if it helps you express the idea more clearly. \
Feel free to reach out via any of the direct contacts listed in [my profile](https://github.com/MorevM)
if that's more convenient for you.

---

## 💌 Issues & PRs

- Please use the provided **issue and PR templates** when possible - they help keep reports and contributions clear and structured;
- If your case doesn't fit any template, feel free to open a plain issue/PR, but try to provide enough context;
- Prefer discussing large ideas in an issue **before** sending a PR.

### Useful links

- [Guide: Contributing to a project](https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-a-project)
- [Guide: Creating a pull request](https://help.github.com/articles/creating-a-pull-request/)
- [Create a new issue](https://github.com/MorevM/bem-stylelint-plugin/issues/new/choose)
- [Open a pull request](https://github.com/MorevM/bem-stylelint-plugin/compare)

---

## ⚙️ Development workflow

Development uses **Node.js 24** and **pnpm 11**, matching CI. \
End-users can install and run the plugin with **Node.js 20 or higher**.

---

### Setup

```sh
pnpm install
```

Node.js runs the metadata generator and loads each rule directly from TypeScript.
Include the file extension in relative imports, for example `./utils.ts`.
Define internal aliases such as `#modules/meta` in the `imports` field of `package.json`.

---

### Common scripts

- **`pnpm prepare`** \
  Builds the package and installs Git hooks via [lefthook]. \
  Runs automatically after `pnpm install`.

- **`pnpm test`** \
  Runs the full test suite with [vitest](https://vitest.dev/).

- **`pnpm modules`** \
  Browse shared utilities, inspect their signatures and find usages.
  Run `pnpm modules --help` for available commands.

- **`pnpm affected`** and **`pnpm test:affected`** \
  Inspect the rules, test files and performance scenarios affected by changes since the merge base with
  `origin/master`, including uncommitted changes. Use `--base <ref>` to change the comparison or
  `--file <path>` to inspect a file independently of Git. Use `pnpm affected --json` for scripts.
  `pnpm test:affected` runs the selected tests, including `pnpm test:package` and type checks when listed.
  Preview the plan with `pnpm test:affected --list`.

  The plan explains full runs separately for rules, tests and performance scenarios.
  Changes to `package.json` are compared by field. Adding a helper script leaves the selection unchanged.
  Changes to the lockfile or workspace settings still trigger a full run.

- **`pnpm check:rules`** \
  Checks rule registration, generated metadata, documentation files, shared separators and fixture coverage.
  Run `pnpm generate-meta` if generated files are stale.

- **`pnpm fixtures:check`** \
  Verifies diagnostics, autofixes and repeated fixes without timing them.
  Use `--rule <name>` for one rule and its project scenarios or `--affected` for changed workloads.
  Use `--base <ref>` to choose the comparison base.

- **`pnpm test:package`** \
  Builds and packs the plugin, then installs it in a temporary project with the locally installed Stylelint version.
  Checks diagnostics, autofix, ESM and CommonJS exports, and TypeScript inference.
  Set `STYLELINT_VERSION` to test another release or `PACKAGE_TARBALL` to use an existing archive.

- **`pnpm perf`** \
  Compares affected rules and the consumer project against a Git base.
  See the [performance comparison guide](../performance/README.md) for selections, fixtures and CI reports.

- **`pnpm test:dev`** \
  Starts Vitest in watch mode with a minimal reporter. \
  You can limit the scope to matching files, e.g. `pnpm test:dev no-unused-variables.impl`
  will only run tests from files containing that substring in their path.

- **`pnpm lint`** \
  Runs both ESLint and Stylelint across the codebase. \
  No separate formatter is used. ESLint (with the [Stylistic plugin](https://eslint.style/)) acts as a code formatter.

- **`pnpm lint:fix`** \
  Same as `lint`, but with autofix enabled.

- **`pnpm build`** \
  Generates rule metadata (schemas) and bundles the project.

- **`pnpm docs:dev`** \
  Starts the **VitePress** dev server for documentation.

- **`pnpm docs:build`** \
  Regenerates rule metadata and builds static docs.

- **`pnpm docs:preview`** \
  Runs a local preview of the built docs.

- **`pnpm generate-meta`** \
  Generates rule metadata and schemas from source code.
  This script is invoked before build/docs/release to ensure consistency.

---

### Editor integration & hooks

- If you use **ESLint extension** in your editor, formatting fixes will be applied automatically on save.
- Pre-commit hooks are installed via [lefthook]:
  - Commit messages are validated against [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/);
  - Linting runs on staged files to prevent committing invalid code.

---

## ✒️ Ways to contribute

- Fix a bug
- Improve or add documentation
- Propose a new rule
- Suggest enhancements or options for existing rules
- Improve performance or internal code organization
- Share the project (blog posts, social media)

---

## ✅ Good practices

- Keep PRs small and focused
- Include minimal **❌ incorrect / ✅ correct** code examples
- Update rule docs when behavior changes
- Ensure tests cover both valid and invalid cases
- Discuss breaking changes before implementing

[lefthook]: https://github.com/evilmartians/lefthook
