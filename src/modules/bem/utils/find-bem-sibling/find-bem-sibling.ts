import { isRule } from '#modules/postcss/is-rule/is-rule';
import { isStylelintDirective } from '#modules/rule-utils/is-stylelint-directive/is-stylelint-directive';
import { parseBemClassName } from '../parse-bem-class-name/parse-bem-class-name.ts';
import type { Rule } from 'postcss';
import type { BemOptions } from '#modules/bem/types';

/**
 * Restrictions on moving styles to another rule in the same container.
 */
type Options = BemOptions & {
	/**
	 * Whether a sibling can be crossed or used as the destination.
	 */
	canVisit: (sibling: Rule, isDestination: boolean) => boolean;
};

const simpleClass = /^\.(?:-?[a-z_]|--)[\w-]*$/iu;

/**
 * Resolves a literal class or a single SCSS suffix such as `&__title`.
 *
 * @param   selector   Authored selector of the current rule.
 * @param   parent     Resolved enclosing class or an empty string for flat rules.
 *
 * @returns            Full class selector when no other selectors can match.
 */
export const resolveSimpleClass = (selector: string, parent: string) => {
	if (!parent) return simpleClass.test(selector) ? selector : undefined;
	return /^&[\w-]+$/u.test(selector) ? parent + selector.slice(1) : undefined;
};

/**
 * Finds an exact sibling without crossing a selector that could also match the target.
 * Only different elements of the same block are assumed to be mutually exclusive.
 *
 * @param   source      Rule whose styles would move.
 * @param   selector    Authored selector of the destination.
 * @param   parent      Resolved enclosing class or an empty string for flat rules.
 * @param   options     BEM separators and rule-specific movement restrictions.
 * @param   direction   Search one side only when processing moves in source order.
 *
 * @returns             Reachable sibling and insertion order preserving the cascade.
 */
export const findBemSibling = (
	source: Rule, selector: string, parent: string, options: Options, direction?: -1 | 1,
) => {
	if (!source.parent) return;
	const resolved = resolveSimpleClass(selector, parent);
	if (resolved && options.isUtilityClass?.(resolved.slice(1))) return;
	const target = resolved ? parseBemClassName(resolved.slice(1), options.separators) : undefined;
	const siblings = source.parent.nodes;
	const start = siblings.indexOf(source);
	const search = (step: -1 | 1) => {
		for (let index = start + step; index >= 0 && index < siblings.length; index += step) {
			const sibling = siblings[index];
			if (!isRule(sibling) || !options.canVisit(sibling, sibling.selector === selector)) return;
			// Siblings share the same parent, so identical branches also match in nested SCSS.
			if (sibling.selector === selector) {
				if (isStylelintDirective(sibling.prev())) return;
				return { rule: sibling, shouldPrepend: step === 1 };
			}

			// Only simple classes can justify crossing an intervening rule.
			const otherSelector = resolveSimpleClass(sibling.selector, parent);
			if (!target?.element || !otherSelector || options.isUtilityClass?.(otherSelector.slice(1))) return;
			const other = parseBemClassName(otherSelector.slice(1), options.separators);
			if (!other?.element || other.block?.value !== target.block?.value
				|| other.element.value === target.element.value) return;
		}
	};
	return direction ? search(direction) : search(-1) ?? search(1);
};
