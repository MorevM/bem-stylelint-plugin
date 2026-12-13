# Rule utilities

Place rule-specific utilities in `src/rules/<rule>/utils/<utility>/` and add a colocated `<utility>.test.ts` for each utility.
When more than one rule needs a utility, move it to the appropriate shared module under `src/modules/`.

## Test fixtures

Use realistic values in the same format as production inputs.
Build serialized inputs from readable data when inline strings obscure the case.
Write CSS and SCSS examples as multiline template literals in both `code` and `fixed`.
Put nested rules and declarations on separate lines so the scope of each edit is visible.
`createTestRule` applies `stripIndent` automatically.

Use `warnings` even for a single diagnostic. Specify `message`, `line`, `column`, `endLine` and `endColumn`
for each warning to show the exact range in the original `code` after indentation is stripped.
In autofix tests, include the surrounding unchanged code in `fixed` so readers can see where the edit starts and ends.

For integration tests that check how rules interact, use `createTestRule` and enable the other rules through `extraRules`.

## Documentation

Write developer-facing documentation that explains the reasoning, demonstrates behavior, and helps readers predict results.

### Content

- Start with a concrete description of what the feature does. \
  Assume familiarity with basic development tools; explain project-specific concepts when introduced.
- Explain motivation through practical situations: what the developer needs to do, what makes it difficult,
  and how the proposed approach helps. Support claims about readability or maintainability with a concrete mechanism.
- Show a simple working path first, then customization and advanced scenarios. Introduce complex configurations through practical recipes.
- Use direct, natural language. Preserve useful authorial voice, scenarios, and analogies while keeping technical descriptions precise.

### Accuracy and examples

- Verify behavior against current implementation, types, defaults, and relevant tests.
  Resolve inconsistencies before describing behavior as established.
- Explain option semantics: defaults, omitted and empty values, precedence, interactions,
  and whether customization replaces or extends existing behavior.
- Use focused, comparable examples. Preserve context between variants and change the parts relevant to the explanation.
  Comments should explain the result, the cause of an error, or the required correction.
- Provide enough context to use each example; make configuration fragments distinguishable from complete examples.

### Structure and formatting

- Avoid walls of text.
  Use short paragraphs, descriptive headings, lists, tables, inline code, and restrained emphasis to make information easy to scan.
- Use VitePress `::: code-group` for related alternatives, configuration variants,
  and before/after comparisons when tabs improve comprehension. Give tabs meaningful labels.
- Put useful but optional material in `::: details Title`: full type definitions, long configurations,
  additional examples, implementation background, and advanced recipes.
- Keep essential instructions, core behavior, and consequential limitations visible in the main flow.
- Use VitePress callouts and code highlighting to direct attention to specific information.
- Adapt structure and length to the subject. Avoid empty template sections and repeated explanations that add no meaning.
- Keep pages usable through direct links. Reuse shared documentation fragments and explain why linked features or concepts are relevant.
- Prioritize factual errors, misleading examples, and obstacles to understanding. Preserve sections that already work well.
- When documentation and implementation disagree, identify the intended contract.
  Do not silently rewrite a documented guarantee to match a possible implementation bug.
