# @morev/bem/no-detached-entities

Requires BEM entities and their local extensions to be declared within their lexical owners.

::: info
The following examples use the default options, but nesting requirements
are **highly** configurable to match your preferred level of strictness.
:::

::: code-group

```scss [❌ State outside its entity]
.card {}

// ❌ The hover styles are separate from the card. Move them inside `.card`.
.card:hover {} /* [!code error] */
```

```scss [✅ State inside its entity]
.card {
  &:hover {}
}
```

:::

::: code-group

```scss [❌ Element outside its block]
.card {}

// ❌ The element is outside its block. Move it inside `.card`.
.card__title {} // [!code error]
```

```scss [✅ Element inside its block]
.card {
  &__title {}
}
```

:::

::: code-group

```scss [❌ Modifier outside its element]
.card {
  &__title {}

  // ❌ The modifier is next to its element. Move it inside `&__title`.
  &__title--large {} // [!code error]
}
```

```scss [✅ Modifier inside its element]
.card {
  &__title {
    &--large {}
  }
}
```

:::

## Motivation

Finding a BEM entity should be enough to understand how it looks and behaves.
When elements, modifiers, or local extensions are declared separately from the entity they belong to,
related styles are scattered across sibling declarations.
Changing or removing the entity then requires searching for every selector that belongs to or extends it.

Keeping these declarations together makes their ownership visible when reading, changing, or removing a component.
Each entity gives its related styles one predictable location.
You can read its modifiers and states alongside the base styles, find a block’s elements within that block,
and update or remove them together without leaving detached selectors behind.

## Selectors with several classes

The rule checks nesting only when it can identify a single owner.
A base class and its modifier form a chain, as in `.card.card--wide`.
Different blocks, a block and its element, or independent modifiers have no unique owner.
Adding a value to one modifier does not give it precedence over another.

```scss
.order-modal {
  &.modal-base__panel--wide {} // Only no-mixed-entities reports this combination.
}

.card {
  &--wide {
    &.card--theme_dark {} // Both rules allow independent modifiers.
  }

  &--wide:hover {} // Nest &:hover inside &--wide. [!code error]
  &__title.is-active {} // With is-* configured as a utility, nest &.is-active inside &__title. [!code error]
}
```

The first example keeps the parent class through `&`. In the last two selectors,
the suffix creates a new modifier or element, which owns the following condition.
Configure [utilityClasses](#utilityclasses) to distinguish states from other blocks.
Enable [no-mixed-entities](/rules/no-mixed-entities) separately to report different blocks
or elements on one DOM node. It has no effect on nesting checks or fixes.

## Native CSS

Native CSS nesting cannot concatenate `&__title` or `&--large`.
Standalone elements and modifiers are therefore allowed.
Their local extensions still require nesting:

```css
.block__title--large {
  &:hover { color: red; }
  &::before { content: ''; }
}

.block__title--large:hover {} /* [!code error] */
```

## Rule options

All options are optional and come with recommended default values.

::: code-group

```js [Enabling a rule without options]
// 📄 stylelint.config.js

export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-detached-entities': true,
  },
};
```

```js [Enabling a rule with custom options]
// 📄 stylelint.config.js

export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-detached-entities': [true, {
      nesting: {
        element: ['block'],
        blockModifier: ['block'],
        blockModifierValue: [
          { parent: 'blockModifier', when: ['exists', 'shared'] },
          'block',
        ],
        elementModifier: ['element'],
        elementModifierValue: [
          { parent: 'elementModifier', when: ['exists', 'shared'] },
          'element',
        ],
      },
      autofix: { enabled: true },
      ignore: [],
      utilityClasses: [],
      separators: {
        element: '__',
        modifier: '--',
        modifierValue: '_',
      },
    }],
  },
};
```

:::

::: details Show full type of the options

```ts
type PrimaryOption = true;

/** Conditions account for the surrounding at-rules and selector context. */
type Condition = 'exists' | 'shared';

/** Conditional entries precede all unconditional alternatives; an empty array sets no requirements. */
type Policy<Parent extends string> = Array<Parent | {
  /** Own canonical ancestor required when the condition matches. */
  parent: Parent;

  /** Arrays match if either condition holds. */
  when: Condition | Condition[];
}>;

/** Selector and its nearest compatible declaration location. */
type Owner = {
  /** Full BEM selector in owners and path, display selector in suggestion. */
  readonly selector: string;

  /** Nearest compatible declaration line; absent when no suitable declaration exists. */
  readonly line?: number;
};

/** Unquoted selectors used by the built-in message. */
type NestingSuggestion = {
  /** Selector or condition to move, without surrounding quotes. */
  readonly target: string;

  /** Suggested immediate parents, limited to the selected parent when a path is present. */
  readonly parents: readonly Owner[];

  /** Remaining nesting steps including the target. Empty when a single step suffices. */
  readonly steps: readonly Owner[];
};

type SecondaryOption = {
  /** Omitted categories inherit defaults; supplied arrays replace their defaults. */
  nesting?: {
    /** Base element ownership. */
    element?: Policy<'block'>;

    /** Block modifier ownership. */
    blockModifier?: Policy<'block'>;

    /** Block modifier-value ownership. */
    blockModifierValue?: Policy<'block' | 'blockModifier'>;

    /** Element modifier ownership. */
    elementModifier?: Policy<'block' | 'element'>;

    /** Element modifier-value ownership. */
    elementModifierValue?: Policy<'block' | 'element' | 'elementModifier'>;
  };

  /** Nest local extensions inside the full class in CSS or follow `nesting` in SCSS. */
  autofix?: {
    /** @default false */
    enabled?: boolean;
  };

  /**
   * Full class names excluded from BEM parsing.
   *
   * @default []
   */
  utilityClasses?: Array<string | RegExp>;

  /**
   * BEM separators, also configurable through createDefineRules globals.
   *
   * @default { element: '__', modifier: '--', modifierValue: '_' }
   */
  separators?: Partial<Separators>;

  /**
   * Canonical BEM target selectors to exclude; strings support wildcards and `/pattern/flags` expressions.
   *
   * @default []
   */
  ignore?: Array<string | RegExp>;

  /** Custom messages for ownership violations. */
  messages?: {
    /**
     * @param selector   Complete resolved local selector, including extensions.
     * @param owners     Allowed canonical BEM owners and their compatible declaration locations.
     * @param path       Shortest configured nesting path when intermediate owners are missing; otherwise empty.
     * @param suggestion Display selectors and locations used by the built-in message.
     * @returns          The diagnostic message.
     */
    detached?: (
      selector: string,
      owners: readonly Owner[],
      path: readonly Owner[],
      suggestion: NestingSuggestion,
    ) => string;
  };
};
```

:::

<!-- @include: @/docs/_parts/stylelint-wide-options.md -->

### `nesting`

Defines the nesting requirements for elements and modifiers in SCSS.
Each key controls one type of BEM entity, so you can adjust its allowed parents and conditions independently.

| Key                    | Entity example              |
| ---------------------- | --------------------------- |
| `element`              | `.block__title`             |
| `blockModifier`        | `.block--compact`           |
| `blockModifierValue`   | `.block--theme_dark`        |
| `elementModifier`      | `.block__title--large`      |
| `elementModifierValue` | `.block__title--theme_dark` |

Local extensions (`:hover`, `::before` and so on) must always be nested inside the entity they extend,
regardless of the `nesting` configuration.

Configure where each type of entity belongs.
For example, `elementModifier: ['element']` requires element modifiers inside their own element. \
Use `[]` to allow any placement, or leave a key out to keep its defaults.

The simplest form lists the allowed parents:

<!-- eslint-skip -->

```js
nesting: {
  elementModifier: ['block', 'element'],
},
```

This allows an element modifier either directly inside its block or inside its own element:

```scss
.card {
  // ✅ Directly inside its block.
  &__title--large {}

  &__title {
    // ✅ Inside its own element.
    &--small {}
  }
}

// ❌ Outside both allowed parents. Move it inside `.card` or `.card__title`.
.card__title--muted {}
```

Changing the list to `['element']` requires it to be inside the element, even if that element has no styles of its own:

```scss
.card {
  &__title {
    // ✅ Inside its own element.
    &--small {}
  }

  // ❌ Move this modifier inside `&__title`.
  &__title--large {}
}
```

When several parents are listed, any of them is allowed; their order does not matter.

#### Conditions

You may want to require a wrapper only when it already exists or groups several related entities:

<!-- eslint-skip -->

```js
nesting: {
  element: [
    { parent: 'block', when: 'exists' },
  ],
  elementModifier: [
    { parent: 'element', when: 'shared' },
  ],
  elementModifierValue: [
    { parent: 'elementModifier', when: ['exists', 'shared'] },
  ],
},
```

Here:

- `exists`: elements must be inside their block if it is declared in the same context or an outer one.
- `shared`: element modifiers need an element wrapper when it groups several related modifiers in the same context.
- `['exists', 'shared']`: values must be inside their modifier-name group if it exists or groups several values.
  **Either** condition is sufficient.
- Conditions are evaluated in order, and the **first matching parent becomes mandatory**.
- If nothing matches, this configuration allows the entity anywhere.

Each tab below represents a separate file using this configuration:

::: code-group

```scss [One value]
// ✅ No wrapper is needed yet.
.card__title--theme_dark {}
```

```scss [Two values]
// ❌ Both values now need a shared `.card__title--theme` wrapper.
.card__title--theme_dark {} // [!code error]

.card__title--theme_light {} // [!code error]
```

```scss [Grouped values]
// ✅ One wrapper is enough; no extra element or block is required.
.card__title--theme {
  &_dark {}
  &_light {}
}
```

:::

If `.card__title--theme` is already declared, even a single value must be nested inside it.

You can also combine conditions with unconditional alternatives:

<!-- eslint-skip -->

```js
nesting: {
  elementModifier: [
    { parent: 'element', when: 'exists' },
    'block',
  ],
},
```

If the element is declared, its modifiers **must** be inside it.
Otherwise, they belong directly inside the block, creating that block declaration if necessary.

::: code-group

```scss [Element not declared]
.card {
  // ✅ No element declaration exists, so the block is an allowed parent.
  &__title--large {}
}
```

```scss [Element declared]
.card {
  &__title {}

  // ❌ The element exists. Move this modifier inside `&__title`.
  &__title--large {} // [!code error]
}
```

:::

Put conditions first.
Parents listed after the conditions are alternatives only when none of the conditions match.
If you omit those alternatives, an entity can be placed anywhere when no condition matches, including outside a block.

#### Recipes

::: details Enforce the full BEM hierarchy

Require each entity inside its immediate BEM parent: block → element → modifier name → value.
Block modifiers belong directly inside their block.
Every required parent must be declared, even if it has no styles of its own.

<!-- eslint-skip -->

```js
nesting: {
  element: ['block'],
  blockModifier: ['block'],
  blockModifierValue: ['blockModifier'],
  elementModifier: ['element'],
  elementModifierValue: ['elementModifier'],
},
```

```scss
.card {
  &--theme {
    // ✅ Even one value needs its modifier-name group.
    &_dark {}
  }

  // ❌ Move this value inside `&--theme`.
  &--theme_light {} // [!code error]

  &__title {
    &--size {
      // ✅ Element modifier values follow the full hierarchy too.
      &_large {}
    }

    // ❌ Move this value inside `&--size`.
    &--size_small {} // [!code error]
  }

  // ❌ Move this modifier inside `&__title`.
  &__title--muted {} // [!code error]
}

// ❌ Move this element inside `.card`.
.card__footer {} // [!code error]
```

:::

::: details Make modifier-name groups optional

Allow both forms, so authors can group values when it makes the styles easier to read.
An existing group does not require moving other values inside it.

<!-- eslint-skip -->

```js
nesting: {
  blockModifierValue: ['block', 'blockModifier'],
  elementModifierValue: ['element', 'elementModifier'],
},
```

```scss
.card {
  // ✅ A value can stay directly inside the block even when its group exists.
  &--theme_dark {}

  &--theme {
    // ✅ Nesting inside the modifier-name group is also allowed.
    &_light {}
  }

  &__title {
    // ✅ The same choice applies to element modifier values.
    &--size_large {}

    &--size {
      &_small {}
    }
  }

  // ❌ Move this value inside `&__title` or its `&--size` group.
  &__title--size_medium {} // [!code error]
}
```

:::

::: details Nest modifiers inside an existing element, otherwise inside the block

Keep an element's modifiers with its base styles when the element is declared.
If it is absent, allow modifiers directly inside the block without requiring an empty element wrapper.
This recipe changes `elementModifier`; modifier values keep their default nesting requirements.

<!-- eslint-skip -->

```js
nesting: {
  elementModifier: [
    { parent: 'element', when: 'exists' },
    'block',
  ],
},
```

Each example below is a separate file.
Without an element declaration, the block is the required parent:

```scss
.card {
  // ✅ No `.card__title` declaration exists.
  &__title--large {}
}

// ❌ The modifier still needs its block. Move it inside `.card`.
.card__title--small {} // [!code error]
```

Once the element is declared, it becomes the required parent for its modifiers:

```scss
.card {
  &__title {
    // ✅ The modifier is inside its declared element.
    &--large {}
  }

  // ❌ The element exists. Move this modifier inside `&__title`.
  &__title--small {} // [!code error]
}
```

:::

::: details Require wrappers only when they exist or group related entities

Allow a declaration to stand on its own until a parent is declared or several related entities need grouping.
The first matching parent in each list is required; if none matches, there is no structural nesting requirement.

<!-- eslint-skip -->

```js
nesting: {
  element: [
    { parent: 'block', when: ['exists', 'shared'] },
  ],
  blockModifier: [
    { parent: 'block', when: ['exists', 'shared'] },
  ],
  blockModifierValue: [
    { parent: 'blockModifier', when: ['exists', 'shared'] },
    { parent: 'block', when: ['exists', 'shared'] },
  ],
  elementModifier: [
    { parent: 'element', when: ['exists', 'shared'] },
    { parent: 'block', when: ['exists', 'shared'] },
  ],
  elementModifierValue: [
    { parent: 'elementModifier', when: ['exists', 'shared'] },
    { parent: 'element', when: ['exists', 'shared'] },
    { parent: 'block', when: ['exists', 'shared'] },
  ],
},
```

Each example below is a separate file.
A single value needs no wrapper:

```scss
// ✅ No parent is declared or needed for grouping.
.card__title--theme_dark {}
```

Adding another value requires a shared modifier-name group:

```scss
// ❌ Move both values inside a shared `.card__title--theme` group.
.card__title--theme_dark {} // [!code error]

.card__title--theme_light {} // [!code error]
```

That group is enough while no element or block declaration exists:

```scss
// ✅ The values are grouped; no extra element or block wrapper is required.
.card__title--theme {
  &_dark {}
  &_light {}
}
```

An existing parent requires nesting even when there is only one child:

```scss
.card__title {}

// ❌ The element exists. Move this group inside `.card__title`.
.card__title--theme { // [!code error]
  &_dark {}
}
```

:::

::: details Allow standalone entities while keeping their states nested

This applies the rule's **native CSS behavior** to SCSS.
Setting all five categories to `[]` allows elements and modifiers anywhere.
States, pseudo-elements, attributes, and other local extensions still belong inside their complete entity.

<!-- eslint-skip -->

```js
nesting: {
  element: [],
  blockModifier: [],
  blockModifierValue: [],
  elementModifier: [],
  elementModifierValue: [],
},
```

```scss
// ✅ Elements and modifiers can stand on their own.
.card__title {}

.card__title--large {}

.card--compact {}

.card--theme_dark {}

.card__title--size_large {
  // ✅ States stay inside the complete entity they extend.
  &:hover {}
}

// ❌ Move this state inside `.card__title--size_large`.
.card__title--size_large:focus {} // [!code error]
```

:::

**Every recipe still requires local extensions to be nested inside their complete entity.**
The map does not change native CSS behavior.

### `autofix`

By default, the rule reports detached selectors and leaves the source unchanged. \
Set `autofix.enabled` to `true` to nest local extensions with `--fix` or fix on save. \
The rule reuses existing parents and creates missing ones in a single pass.

```js{3}
const rules = {
  '@morev/bem/no-detached-entities': [true, {
    autofix: { enabled: true }
  }],
};
```

In [native CSS](#native-css), the full class name stays intact.

::: code-group

```css [Before]
.breadcrumbs__item::before {
  content: "/";
}
```

```css [After]
.breadcrumbs__item {
  &::before {
    content: "/";
  }
}
```

:::

In SCSS, the rule follows [`nesting`](#nesting) to choose the required parents.

::: code-group

```scss [Before]
.base-image {
  &--preloader:not(.is-loaded) {
    background-image: url("preloader.svg");
  }
  &--preloader.is-loaded {
    background-image: none;
  }
}
```

```scss [After]
.base-image {
  &--preloader {
    &:not(.is-loaded) {
      background-image: url("preloader.svg");
    }
    &.is-loaded {
      background-image: none;
    }
  }
}
```

:::

:::: details How autofix groups rules and when it skips them

When every class in a selector list has the same condition, the rule nests it once.
This also works for SCSS suffixes such as `&__slide:hover, &__caption:hover` under `.gallery`.

::: code-group

```css [Before]
.gallery__slide:hover, .gallery__caption:hover {
  color: navy;
}
```

```css [After]
.gallery__slide, .gallery__caption {
  &:hover {
    color: navy;
  }
}
```

:::

Consecutive conditions keep their original order and share any parents they need.
For example, `&__item--active:focus` inside `.menu` becomes `&__item` → `&--active` → `&:focus`.

In SCSS, the rule checks `exists` and `shared` for the whole group.
With the default settings, two values of the same modifier need a common parent.

::: code-group

```scss [Before]
.button {
  &--theme_dark:disabled { color: silver; }
  &--theme_light:disabled { color: gray; }
}
```

```scss [After]
.button {
  &--theme {
    &_dark {
      &:disabled { color: silver; }
    }
    &_light {
      &:disabled { color: gray; }
    }
  }
}
```

:::

If a parent already exists, it stays in place.
Conditions written before it go at the start of its body. Those written after it go at the end.
The same order applies at each level. If a declaration blocks the move to a nested parent,
the entire condition stays where it was.

Like [`no-grouped-entities`](./no-grouped-entities#merging-existing-rules), the fix assumes that
**different elements of the same BEM block never share an HTML element**.
Here, `&__title:hover` can move past `&__caption` into `&__title`:

```scss
.card {
  &__title { color: navy; }
  &__caption { color: gray; }
  &__title:hover { color: blue; } // [!code highlight]
}
```

A utility class such as `.muted` can apply to the title itself.
Moving the hover state above it could change the winning color from blue to gray:

```scss
.card {
  &__title { color: navy; }
  .muted { color: gray; }
  &__title:hover { color: blue; } // [!code error]
}
```

Declarations, comments, contextual selectors and modifiers of the same element also stop the move.
If the stylesheet uses `@extend`, the fix only moves conditions into adjacent parents.

These cases also require manual review:

- CSS selectors with a qualifier before the class, such as `button.btn:hover`.
- Indented Sass and SCSS selectors without a static parent suffix such as `&__item`.
- Lists with different conditions, ignored selectors or branches that need additional nesting levels.
- Interpolation, conditions with another `&`, nested rules or local Sass bindings.
- Moves across at-rule boundaries or edits that would change the required parent of an existing declaration.
- Edits that could change a Stylelint directive's scope. In Stylelint 16 and 17,
  any disabled range prevents this fix throughout the file.

::::

### `ignore`

Skip selected BEM entities when checking nesting.
Use their full class selectors, including the leading dot:

<!-- eslint-skip -->

```js
ignore: ['.card__legacy'],
```

```scss
// ✅ This element is ignored, so no block wrapper is required.
.card__legacy {
  // ✅ This modifier is correctly nested inside its element.
  &--active {}
}

// ✅ States and other local extensions of the ignored element are skipped too.
.card__legacy:hover {}

// ❌ This modifier is not ignored. Move it inside `.card__legacy`.
.card__legacy--muted {} // [!code error]
```

Use `.card__legacy*` to ignore the element and all its modifiers.
You can also use regular expressions, such as `/^\.vendor-/` or the string `'/vendor/i'`.

Ignoring an entity does not disable checks for everything nested inside it.

### `utilityClasses`

<!-- @include: @/docs/_parts/utility-classes.md -->

---

### `separators`

<!-- @include: @/docs/_parts/separators.md#header -->

### `messages`

<!-- @include: @/docs/_parts/custom-messages.md#header -->

By default, the warning names the parent to nest inside and gives its line number when the parent exists.
For several missing levels, it shows the remaining nesting path.

```scss
.card {
  // Expected ":hover" to be nested inside "&__title".
  &__title:hover {} // [!code error]

  // Expected nesting: "&__title" → "&--active" → "&:focus".
  &__title--active:focus {} // [!code error]
}
```

In native CSS, the parent retains its full class name, such as `.card__title--active`.

#### Translating the built-in message

Use the fourth argument of `messages.detached` to keep the same selectors and line numbers in another language.
The rule supplies unquoted selectors so you can choose the punctuation.

Every suggestion includes `target`, `parents` and `steps`. You can show the immediate parent,
the remaining nesting path, or both.

| Selector inside `.card`  | `target` | Selectors in `parents` | Selectors in `steps`                 |
| ------------------------ | -------- | ---------------------- | ------------------------------------ |
| `&__title:hover`         | `:hover` | `&__title`             | Empty                                |
| `&__title--active:focus` | `:focus` | `&--active`            | `&__title` → `&--active` → `&:focus` |


```js
// Example of Russian translation

const format = ({ selector, line }) => line ? `«${selector}» (строка ${line})` : `«${selector}»`;

export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-detached-entities': [true, {
      messages: {
        detached: (_selector, _owners, _path, { target, parents, steps }) => {
          if (steps.length) {
            return `Ожидаемая вложенность: ${steps.map(format).join(' → ')}.`;
          }

          return `Вложите «${target}» в ${parents.map(format).join(' или ')}.`;
        },
      },
    }],
  },
};
```


::: details Show function signature

```ts
/**
 * Selector and its nearest compatible declaration location.
 */
type Owner = {
  /**
   * Full BEM selector in owners and path, display selector in suggestion.
   */
  readonly selector: string;

  /**
   * Nearest compatible declaration line; omitted when no suitable declaration exists.
   */
  readonly line?: number;
};

/** Unquoted selectors used by the built-in message. */
type NestingSuggestion = {
  /** Selector or condition to move, without surrounding quotes. */
  readonly target: string;

  /** Suggested immediate parents, limited to the selected parent when a path is present. */
  readonly parents: readonly Owner[];

  /** Remaining nesting steps including the target. Empty when a single step suffices. */
  readonly steps: readonly Owner[];
};

/** Custom messages for nesting violations. */
export type MessagesOption = {
  /**
   * Custom message for a BEM entity or local extension declared outside its required parent.
   *
   * @param   selector     Complete resolved selector, including local extensions.
   * @param   owners       Allowed immediate parents and their declaration lines when available.
   * @param   path         Suggested parent chain, from outermost to innermost; empty when no chain is needed.
   * @param   suggestion   Display selectors and locations used by the built-in message.
   *
   * @returns              The error message to report.
   */
  detached?: (
    selector: string,
    owners: readonly Owner[],
    path: readonly Owner[],
    suggestion: NestingSuggestion,
  ) => string;
};
```

`path` excludes the offending selector and describes the suggested hierarchy after creating missing parents.
With conditional policies, it can differ from `owners`, which describes the current requirement.

:::

<!-- @include: @/docs/_parts/custom-messages.md#formatting -->

## Defaults

In both CSS and SCSS, local extensions (states, pseudo-elements, attributes, and qualifying classes)
belong inside the complete entity they extend.

```scss
.card {
  &__title {
    &--large {
      // ✅ The state is inside the complete entity it extends.
      &:hover {}
    }

    // ❌ Being inside the element is not enough. Move this state inside `&--large`.
    &--large:focus {} // [!code error]
  }
}
```

In SCSS, the default nesting requirements are:

- Elements and block modifiers belong directly inside their block.
- Element modifiers belong directly inside their element.
- Modifier values belong inside their modifier-name group when that group exists in the same or an outer context,
  or when two or more distinct values in the same context need a shared group.
  Otherwise, a single value may be declared directly inside its block or element.

Each tab below represents a separate file using the default options:

::: code-group

```scss [One value]
.card {
  // ✅ A single value needs no modifier-name group.
  &--theme_dark {}
}
```

```scss [Two values]
.card {
  // ❌ Move both values inside a shared `&--theme` group.
  &--theme_dark {} // [!code error]
  &--theme_light {} // [!code error]
}
```

```scss [Grouped values]
.card {
  &--theme {
    // ✅ The values share their modifier-name group.
    &_dark {}
    &_light {}
  }
}
```

:::
