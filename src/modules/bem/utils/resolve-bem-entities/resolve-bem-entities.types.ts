import type { AtRule, Rule } from 'postcss';
import type { BemOptions } from '#modules/bem/types';

/**
 * Options used to parse or resolve BEM entities from selectors.
 * Can include either a rule node from PostCSS, or a raw selector string.
 */
export type Options = BemOptions & ({
	/**
	 * PostCSS rule or at-rule providing the context for the selector.
	 */
	rule: Rule | AtRule;

	/**
	 * Optional raw selector string (overrides rule.selector if provided).
	 *
	 * @example '&__custom-element'
	 */
	source?: string;
} | {
	/**
	 * Raw selector string.
	 *
	 * @example '.block__item--mod'
	 */
	source: string;
});
