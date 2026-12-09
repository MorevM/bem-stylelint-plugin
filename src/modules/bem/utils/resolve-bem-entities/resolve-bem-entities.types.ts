import type { AtRule, Rule } from 'postcss';
import type { Separators } from '#modules/shared';

/**
 * Options used to parse or resolve BEM entities from selectors.
 * Can include either a rule node from PostCSS, or a raw selector string.
 */
export type Options = {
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

	/**
	 * Set of BEM separators to use for parsing.
	 */
	separators: Separators;
} | {
	/**
	 * Raw selector string.
	 *
	 * @example '.block__item--mod'
	 */
	source: string;

	/**
	 * Set of BEM separators to use for parsing.
	 */
	separators: Separators;
};
