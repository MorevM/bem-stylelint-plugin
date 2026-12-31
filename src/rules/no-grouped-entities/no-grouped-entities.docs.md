# @morev/bem/no-grouped-entities

Prevents BEM entities from having both grouped and separate declarations.

::: code-group

```scss [❌ Grouped and separate declarations]
.block {
  &__title, // [!code error]
  &__table-heading {
    font-weight: 700;
  }

  &__title { // [!code highlight]
    font-size: 16px;
  }
}
```

```scss [✅ Independent entity declarations]
.block {
  &__table-heading {
    font-weight: 700;
  }

  &__title {
    font-weight: 700;
    font-size: 16px;
  }
}
```

:::

:::: info Default behavior vs `strict`
By default, different BEM entities may share a selector list **while that group remains their only declaration owner.**
Enable [`strict`][strict] to disallow such groups and use [`allowGroups`][allow-groups] for explicit exceptions.

::: code-group

```scss [✅ Default behavior]
.block {
  &__title,
  &__table-heading {
    font-weight: 700;
  }
}
```

```scss [❌ Strict behavior]
.block {
  &__title,
  &__table-heading { // [!code error]
    font-weight: 700;
  }
}
```

:::
::::

## Motivation

Grouping entities is convenient while their declarations are identical.
It becomes risky when one of them also receives declarations from another rule:
the entity now has both an individual owner and a shared owner which is easy to miss during changes or removal.

The default behavior reports that transition and points to the affected branch in the original group:

```scss
.block {
  // ❌ `title` is reported because it also has a separate owner below.
  &__title, // [!code error]
  &__table-heading {
    font-weight: 700;
  }

  // This separate declaration turns the valid group into a violation.
  &__title:hover { // [!code highlight]
    color: rebeccapurple;
  }
}
```

Nested declarations that apply to the entire group remain **valid**:

```scss
.block {
  &__title,
  &__table-heading {
    // ✅ Base declarations apply to the entire group.
    color: rebeccapurple;
    font-size: 16px;
    font-weight: 700;

    // ✅ The nested state also applies to the entire group.
    &:hover { // [!code highlight]
      color: crimson; // [!code highlight]
    }

    // ✅ Conditional declarations also apply to the entire group.
    @media (width > 768px) { // [!code highlight]
      font-size: 20px; // [!code highlight]
    }
  }
}
```

## Entity identity

Each BEM entity is identified by its block, element, modifier name, and modifier value.
Default and strict behavior use this identity differently.

**Default behavior** checks declarations outside the group's lexical subtree.
When a group declares different elements, each element is a declaration owner.
For example, `.block__title:hover` also declares styles for a grouped `.block__title`.

```scss
.block {
  // ❌ `title` also has a separate declaration below.
  &__title, // [!code error]
  &__label {
    color: rebeccapurple;
  }

  &__title:hover { // [!code highlight]
    color: crimson;
  }
}
```

When a group contains only local states and modifiers of one block or element,
the rule compares their **fully resolved selectors**.
Here, the group resolves to `.icon:hover` and `.icon--active`. Only `.icon:hover` appears again,
so the warning underlines the grouped `&:hover` and points to the separate `&:hover` rule below.

```scss
.icon {
  // This `&:hover` is flagged because of later separate declaration
  &:hover, &--active { color: red; } // [!code error]

  &:hover { opacity: .8; } // [!code highlight]
}
```

**Strict behavior** compares identities within the selector list itself.
Different elements, modifiers, and modifier values are separate entities,
so they cannot share a rule in this mode:

```scss
.block {
  // ❌ The navigation buttons are distinct declaration owners.
  &__previous-button,
  &__next-button { // [!code error]
    block-size: 32px;
    inline-size: 32px;
  }
}
```

Different conditions and pseudo-elements of the same entity are not distinct BEM targets,
so these selector lists remain valid in both modes:

```scss
.block {
  // ✅ Different states of `title` target the same entity.
  &__title:hover,
  &__title:focus-visible {
    color: rebeccapurple;
  }

  // ✅ Pseudo-elements of `box` target the same entity.
  &__box::before,
  &__box::after {
    background-color: currentcolor;
  }

  // ✅ Different contexts still target the same `link` entity.
  &__link {
    &:hover,
    .toolbar:hover & {
      text-decoration: underline;
    }
  }
}
```

The rule resolves SCSS and native CSS nesting and checks the rightmost direct BEM target of each selector-list branch.
Selectors without an unambiguous direct target are skipped.

At the stylesheet root or inside a top-level `@media`, each branch can declare its own block.
Inside a BEM block, both modes count only targets belonging to that block.
When a parent selector list expands a nested branch several ways, all expansions must declare the same local entity.
For example, `.widget { .alpha {} }` styles a descendant, so a top-level `.alpha, .beta {}` can remain their only declaration.
Conversely, `.widget__body { .theme &, .theme &--active {} }` targets two entities of `widget` and is reported in strict mode.
Use [`no-side-effects`](./no-side-effects) to report styles applied to other blocks.

## Rule options

All options are optional and come with recommended default values.

::: code-group

```js [Enabling a rule without options]
export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-grouped-entities': true,
  },
}
```

```js [Enabling a rule with custom options]
export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-grouped-entities': [true, {
      utilityClasses: [],
      separators: {
        element: '__',
        modifier: '--',
        modifierValue: '_',
      },
      strict: true,
      messages: {
        redeclared: (target, line) =>
          `Declare ${target} separately (also declared on line ${line}).`,
        grouped: (target, owner) =>
          `Declare ${target} separately from ${owner}.`,
      },
    }],
  },
}
```

:::

::: details Show full type of the options

```ts
export type NoGroupedEntitiesOptions = {
  /**
   * Whether to reject every selector list that targets different BEM entities.
   * Default mode checks local states and modifiers of one block or element by their full selectors.
   *
   * @default false
   */
  strict?: boolean;

  /**
   * Selector lists allowed in both modes. Use `&` for the shared BEM block or element.
   * Name elements explicitly, such as `&__label`, to match relative to their block.
   * An array is shorthand for `equals`. A nested array offers alternatives for one branch.
   */
  allowGroups?: (
    | (string | string[])[]
    | { equals: (string | string[])[] }
    | { includes: (string | string[])[]; maxSize?: number }
  )[];

  /**
   * Controls how Stylelint fixes grouped declarations.
   */
  autofix?: {
    /**
     * Merge shared declarations in source order.
     * In strict mode, also create separate rules for branches without an existing owner.
     *
     * @default false
     */
    enabled?: boolean;
  };

  /**
   * Full class names excluded from BEM parsing.
   *
   * @default []
   */
  utilityClasses?: Array<string | RegExp>;

  /**
   * Object that defines BEM separators used to distinguish blocks, elements, modifiers, and modifier values. \
   * This allows the rule to work correctly with non-standard BEM naming conventions.
   */
  separators?: {
    /**
     * String used as the BEM element separator.
     *
     * @default '__'
     */
    element?: string;

    /**
     * String used as the BEM modifier separator.
     *
     * @default '--'
     */
    modifier?: string;

    /**
     * String used as the BEM modifier value separator.
     *
     * @default '_'
     */
    modifierValue?: string;
  };

  /**
   * Custom message functions for rule violations.
   * If provided, overrides the default error messages.
   */
  messages?: {
    /**
     * Custom message for a declaration that occurs both inside and outside a selector group.
     *
     * @param   target   Authored selector branch or canonical BEM entity.
     * @param   line     Line of the matching external declaration.
     *
     * @returns          The error message to report.
     */
    redeclared?: (target: string, line: number) => string;

    /**
     * Custom message for a BEM entity grouped with another declaration owner.
     *
     * @param   target   Reported selector branch, or its entity name if it expands to multiple selectors.
     * @param   owner    First BEM selector branch, or its entity name if it expands to multiple selectors.
     *
     * @returns          The error message to report.
     */
    grouped?: (target: string, owner: string) => string;
  };
}
```

:::

<!-- @include: @/docs/_parts/stylelint-wide-options.md -->

---

### `strict`

Controls whether every selector list declaring different BEM entities is reported.

#### `false`

Default.
Allows a group until another rule outside its lexical subtree repeats a declaration owner.
For local states and modifiers of one block or element, that owner is the full selector.

```scss
.block {
  &__title,
  &__label {}
}
```

```scss
.block {
  // ❌ `label` also has a separate declaration owner below.
  &__title,
  &__label { // [!code error]
    color: rebeccapurple;
  }

  @media (width > 640px) {
    // This separate declaration turns the group into a violation.
    &__label { // [!code highlight]
      color: crimson;
    }
  }
}
```

#### `true`

Reports a selector list when its branches declare different BEM entities, even if the group is their only declaration owner.
Groups matched by [`allowGroups`][allow-groups] are exempt.

```scss
.block {
  // ❌ Distinct entities cannot share a declaration owner in strict mode.
  &__title, // [!code highlight]
  &__label { // [!code error]
    color: rebeccapurple;
  }
}
```

Enable [`autofix`][autofix] to split simple groups into separate rules.

---

### `allowGroups`

Frequently used selector groups can be explicit exceptions.
For example, a navigation link can share its color between hover and the current page while adding an underline on hover.

::: code-group

```scss [SCSS]
// `&` stands for `.nav-link` in each nested selector.
.nav-link {
  // The rule flags this `&:hover` because it also appears below.
  &:hover, // [!code error]
  &--current {
    color: #3249ad;
  }

  &:hover { // [!code highlight]
    text-decoration: underline;
  }
}
```

```css [CSS]
/* In flat CSS, each `&` becomes `.nav-link`. */
.nav-link:hover, /* [!code error] */
.nav-link--current {
  color: #3249ad;
}

.nav-link:hover { /* [!code highlight] */
  text-decoration: underline;
}
```

:::

Add an exception for the two branches that share the color.

```js
rules: {
  '@morev/bem/no-grouped-entities': [true, {
    allowGroups: [
      // Allow the two branches in the shared color rule above.
      ['&:hover', '&--current'],
    ],
  }],
},
```

The exception works in default and `strict` modes.

Write each exception as an object or an array. The array is shorthand for `equals`, which matches the complete set of branches.
Use a nested array to offer alternatives for one position. Branch order in the stylesheet does not matter.

::: code-group

```js [Config]
// Allow hover together with either modifier. The group has two branches.
allowGroups: [
  { equals: ['&:hover', ['&--current', '&--active']] },
],
```

```scss [Example]
// The exception will match even when `&--active` comes before `&:hover`.
.nav-link {
  &:hover, &--active {
    color: #3249ad;
  }

  &:hover {
    text-decoration: underline;
  }
}
```

:::

Use `includes` when the shared color rule can also cover another state of the link.

::: code-group

```js [Config]
// Require `&:hover` and `&--current` and allow one extra branch.
allowGroups: [
  {
    includes: ['&:hover', '&--current'],
    maxSize: 3,
  },
],
```

```scss [Example]
// The required branches can follow in either order.
.nav-link {
  &:hover, &:focus-visible, &--current {
    color: #3249ad;
  }

  &:hover {
    text-decoration: underline;
  }
}
```

:::

`maxSize` counts the total number of distinct branches. \
Omit it to allow any number of additional branches on the same base.

---

### `autofix`

Autofix is **off by default**, even with `--fix` or fix on save. \
Set `autofix.enabled` to `true` to merge shared declarations into the existing rule for each repeated selector.
Groups matched by [`allowGroups`][allow-groups] stay intact in both modes.

```js{3}
rules: {
  '@morev/bem/no-grouped-entities': [true, {
    autofix: { enabled: true },
  }],
},
```

#### Merging existing rules

In both modes, Stylelint removes the repeated branch from the group and keeps the declarations in source order.

::: code-group

```scss [Before]
.invoice {
  &__subtotal,
  &__total { // [!code error]
    text-align: end;
  }

  &__line {
    text-align: start;
  }

  &__total {
    font-weight: 700;
  }
}
```

```scss [After]
.invoice {
  &__subtotal {
    text-align: end;
  }

  &__line {
    text-align: start;
  }

  &__total {
    text-align: end; // [!code highlight]
    font-weight: 700;
  }
}
```

:::

The rule moves declarations past another rule only when it can do so without changing which styles apply.
It assumes that **you never combine classes for different elements of the same BEM block on a single HTML element**.

:::: details Examples where autofix leaves the group unchanged

::: code-group

```css [Utility class]
/* Moving the color would turn .invoice__total.muted from gray to navy. */
.invoice__subtotal,
.invoice__total { /* [!code error] */
  color: navy;
}

.muted { /* [!code highlight] */
  color: gray;
}

.invoice__total {
  font-weight: 700;
}
```

```scss [Contextual selector]
// The intervening rule also sets text-align on totals inside invoice lines.
.invoice {
  &__subtotal,
  &__total { // [!code error]
    text-align: end;
  }

  &__line &__total { // [!code highlight]
    text-align: start;
  }

  &__total {
    font-weight: 700;
  }
}
```

:::

::::

#### Splitting groups in strict mode

With [`strict: true`][strict], Stylelint creates a separate rule for each selector that doesn't already have one.
The new rules replace the group in the original selector order.

::: code-group

```css [Before]
.card__title,
.card__caption:is(:hover, :focus-visible),
.card__label {
  color: navy;
}

.card__title {
  font-weight: 700;
}
```

```css [After]
.card__caption:is(:hover, :focus-visible) {
  color: navy;
}

.card__label {
  color: navy;
}

.card__title {
  color: navy;
  font-weight: 700;
}
```

:::

If a browser does not support one of the selectors, it ignores the entire original list.
After a split, the browser can still apply the rules for the selectors it supports.

::: details Why wasn't my code fixed?

If any branch can't be fixed safely, the rule leaves the whole group unchanged and reports the violation.

- In default mode, the group stays intact because `.nav__link:focus-visible` has no exact match.
  The only separate rule uses `.nav__link`.

  ```css
  .nav__link:focus-visible,
  .nav__label { color: navy; }

  .nav__link { font-weight: 700; }
  ```

- Selectors with pseudo-classes, attributes or other conditions can merge only with an adjacent rule.

  ```css
  .card__link:hover,
  .card__label { color: navy; }

  .card__badge { color: teal; }

  .card__link:hover { text-decoration: underline; }
  ```

- In SCSS, you can nest simple `&` suffixes at any depth under one class.
  Here, moving `color` past `&--disabled` could change the color of an item that is both active and disabled.

  ```scss
  .card {
    &__item {
      &--active, &--pinned { color: navy; }
      &--disabled { color: gray; }
      &--active { font-weight: 700; }
    }
  }
  ```

- The group and the separate rule must have the same direct parent.
  Autofix works inside `@media`, `@container`, `@supports` and `@layer` blocks,
  but never moves declarations between blocks, even when their conditions match.

  ```css
  @media print {
    .invoice__subtotal, .invoice__total { text-align: end; }
  }

  @media print {
    .invoice__total { font-weight: 700; }
  }
  ```

- The group and any existing rule it merges with must contain only declarations.
  A nested rule also prevents splitting the group in `strict` mode.

  ```scss
  .card {
    &__title, &__caption {
      &:hover, &:focus { color: teal; }
    }
  }
  ```

- The group uses selector interpolation, or its shared declarations use Sass variables or functions.
  Here, moving `color` into `&__title` would make the title teal because `$ink` has a new value there.

  ```scss
  .card {
    $ink: navy;
    &__title, &__label { color: $ink; }

    $ink: teal;
    &__title { font-weight: 700; }
  }
  ```

- An `@extend` anywhere in the stylesheet disables autofix because it can change which selectors match.

  ```scss
  .card__title, .card__label { color: navy; }
  .card__title { font-weight: 700; }

  .heading { @extend .card__title; }
  ```

:::

---

### `utilityClasses`

<!-- @include: @/docs/_parts/utility-classes.md -->

---

### `separators`

<!-- @include: @/docs/_parts/separators.md#header -->

---

### `messages`

<!-- @include: @/docs/_parts/custom-messages.md#header -->

The rule exposes a separate message function for each `strict` value:

- `redeclared(target, line)` is used when `strict` is disabled.
  `target` is the selector branch or BEM entity shown in the warning.
  `line` is the line of the matching declaration.
- With `strict: true`, `grouped(target, owner)` receives the flagged selector and the first BEM selector in the group.
  For `.link:hover, .link--active`, the rule calls `grouped('.link--active', '.link:hover')`.

#### Example

```js
export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-grouped-entities': [true, {
      messages: {
        redeclared: (target, line) =>
          `⛔ Declare "${target}" separately (also declared on line ${line}).`,
        grouped: (target, owner) =>
          `⛔ Declare "${target}" separately from "${owner}".`,
      },
    }],
  },
}
```

::: details Show function signature

```ts
export type MessagesOption = {
  /**
   * Custom message for a declaration that occurs both inside and outside a selector group.
   *
   * @param   target   Authored selector branch or canonical BEM entity.
   * @param   line     Line of the matching external declaration.
   *
   * @returns          The error message to report.
   */
  redeclared?: (target: string, line: number) => string;

  /**
   * Custom message for a BEM entity grouped with another declaration owner.
   *
   * @param   target   Reported selector branch, or its entity name if it expands to multiple selectors.
   * @param   owner    First BEM selector branch, or its entity name if it expands to multiple selectors.
   *
   * @returns          The error message to report.
   */
  grouped?: (target: string, owner: string) => string;
};
```

:::

<!-- @include: @/docs/_parts/custom-messages.md#formatting -->

[allow-groups]: #allowgroups
[autofix]: #autofix
[strict]: #strict
