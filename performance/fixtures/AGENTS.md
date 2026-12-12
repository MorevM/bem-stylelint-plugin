# Benchmark fixtures

- Prefer rule options that exercise more work during linting and autofixing. \
  Benchmark a focused sample of the most demanding combinations to detect performance regressions.
- Choose inputs that trigger that work. \
  For example, a fixture that enables block-name replacement should contain
  a selector with a hardcoded block name.
- Keep the representative fixture small enough to review by eye. \
  Use a realistic component and make it easy to see why each warning or fix is expected.
- Include representative and stress CSS scenarios for every rule that supports CSS.
  Run them with Stylelint's default CSS parser and scope any SCSS parser override to SCSS files.
- Use the plugin's standard BEM separators by default, as in `block__element--modifier_value`.
  When testing custom separators, use an established BEM naming convention.
- Scale the work the rule actually performs in the stress fixture. \
  If the rule inspects only the first BEM block, grow that block.
  For a rename, add references that the fixer must update throughout the file.
- For options that match patterns, include inputs that match early in the list,
  match a later pattern, and miss every pattern. Repeat those cases under load.
- When a fixture defines a custom message, use the callback's full signature
  and include information from every argument in the diagnostic.
- Combine compatible options in one config. Add a separate config when a setting
  selects a different algorithm.
- Keep each config's input stylesheets in its own directory tree so the editor
  uses that config when showing diagnostics.
- Review changes to expected warnings and fixed stylesheets against the intended behavior.
  For a stress fix, check that edits reach the whole fixture, including its last affected selector or reference.
