Use `utilityClasses` to identify classes that qualify a component, such as a JavaScript state.

BEM naming conventions leave the use of additional qualifiers up to you.
In practice, it's common to add utility classes for styling, JavaScript hooks,
and state classes that you toggle with vanilla JavaScript.

In `.card.is-active`, you probably recognize `card` as the block and `is-active` as its state.
The parser sees two classes, either of which could be a valid block name.

`utilityClasses` tells the parser which classes to exclude from BEM analysis.
You can mix exact names, wildcard patterns and regular expressions in the same list.
Each pattern is tested against the full class name without the leading dot.

```js [Example config]
const options = {
  utilityClasses: [
    'visually-hidden',   // Matches only `visually-hidden`
    'is-*',              // Matches any name starting with `is-`, such as `is-active`
    'has-*',             // Matches any name starting with `has-`, such as `has-error`
    /^js-(open|close)-/, // Matches names starting with `js-open-` or `js-close-`
  ],
}
```

By default, the list is empty (`[]`).

Set this option on the rule or share it through [`createDefineRules`](/guide/usage#createdefinerules).
