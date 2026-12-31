# @morev/bem/no-mixed-entities

Reports selectors that require different BEM blocks or elements on the same DOM node.

```scss
.order-modal {
  &.modal-base__panel--wide { // [!code error]
    max-width: 720px;

    &:hover { opacity: 0.9; }
    &::before { content: ''; }
  }
}
```

The width depends on the panel class of a second component.
Moving the declaration into `.modal-base` would leave that dependency in place.
If the width belongs to the order modal, express it with a modifier such as `.order-modal--wide`.
The rule reports the combination once, where it first appears.
The nested states inherit it. Choosing which component should control the width requires a design decision,
so the rule offers no autofix.

## Enable the rule

Enable it explicitly for CSS or SCSS. Use your existing SCSS parser for Sass stylesheets.

```js
export default {
  plugins: ['@morev/bem-stylelint-plugin'],
  rules: {
    '@morev/bem/no-mixed-entities': true,
  },
};
```

## What counts as a mix

Each block and each of its elements has a distinct identity.
Repeated classes, modifier names and modifier values leave that identity unchanged.

::: code-group

```css [❌ Different identities]
.card.modal {}
.card.modal__body--wide {}
.card.card__title {}
.card__title.card__icon--muted {}
.card--wide.modal--wide {}
```

```css [✅ One identity]
.card.card {}
.card.card--wide {}
.card__title.card__title--large {}
.card--wide.card--theme_dark {}
.card--theme_dark.card--wide {}
```

:::

The rule checks the direct classes of each compound selector in each comma-separated branch.
In `.card.modal > .button.icon`, both compounds receive a warning.
Combinators separate nodes, and classes inside functional pseudo-classes stay outside the direct class set.

```css
.card .modal {}
.card > .modal {}
.card:has(.modal) {}
.card:not(.modal) {}
```

The rule resolves `&` and static Sass interpolation before comparing classes.
It skips branches with unresolved interpolation. If several parents expand the same written
combination, the warning shows the first conflicting expansion.
A nested selector that introduces another identity gets its own warning.

```scss
.card {
  $b: #{&};

  &#{$b}__title { // [!code error]
    &:hover {}
    &.badge {} // [!code error]
  }
}
```

## Interaction with no-detached-entities

[no-detached-entities](/rules/no-detached-entities) checks nesting when the selector has a clear owner.
You can enable either rule independently. With both enabled and `utilityClasses: ['is-*']`
shared via [createDefineRules](/guide/usage#createdefinerules), these examples produce the following results.

| SCSS                                            | Rule that reports      |
| ----------------------------------------------- | ---------------------- |
| `.order-modal { &.modal-base__panel--wide {} }` | `no-mixed-entities`    |
| `.card { &--wide { &.card--theme_dark {} } }`   | Neither                |
| `.card { &--wide:hover {} }`                    | `no-detached-entities` |
| `.card { &__title.is-active {} }`               | `no-detached-entities` |

## Rule options

### `utilityClasses`

<!-- @include: @/docs/_parts/utility-classes.md -->

### `separators`

<!-- @include: @/docs/_parts/separators.md#header -->

### `messages`

The optional `mixed` callback receives the first resolved class selector for each distinct identity,
including the leading dot, in selector order. For `.card.card--wide.modal.badge` it receives
`['.card', '.modal', '.badge']`.

```ts
import { defineRules } from '@morev/bem-stylelint-plugin';

const rules = defineRules({
  '@morev/bem/no-mixed-entities': [true, {
    messages: {
      mixed: (classes) => `Separate these BEM entities (${classes.join(', ')}).`,
    },
  }],
});
```

The callback signature is `(classes: readonly string[]) => string | null | undefined`.

<!-- @include: @/docs/_parts/custom-messages.md#formatting -->
