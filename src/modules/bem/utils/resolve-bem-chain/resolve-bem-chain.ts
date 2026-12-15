import { isEmpty } from '@morev/utils';
import { getMostSpecificEntityPart } from '#modules/bem/utils/get-most-specific-entity-part/get-most-specific-entity-part';
import { resolveBemEntities } from '#modules/bem/utils/resolve-bem-entities/resolve-bem-entities';
import { getRuleContentMeta, isAtRule, isRule } from '#modules/postcss';
import type { AtRule, Rule } from 'postcss';
import type { BemEntity } from '#modules/bem';
import type { Separators } from '#modules/shared';
import type { BemChain } from './resolve-bem-chain.types.ts';

/**
 * Traverses up the parent chain to find the nearest parent rule or at-rule
 * (`@nest`, `@at-root`) that contains at least one valid BEM entity.
 *
 * This is used to resolve hierarchical context when building BEM chains,
 * such as tracing a modifier back to its corresponding element or block.
 *
 * @param   rule         Current PostCSS rule or at-rule to start from.
 * @param   separators   BEM separators used to parse entity parts.
 *
 * @returns              An array of BEM entities from the first matching parent rule,
 *                       or `null` if none found.
 */
const getParentBemEntities = (rule: Rule | AtRule, separators: Separators) => {
	let { parent } = rule;

	while (parent) {
		if (isRule(parent) || isAtRule(parent, ['nest', 'at-root'])) {
			const entities = resolveBemEntities({ rule: parent, separators });
			if (!isEmpty(entities)) return entities;
		}

		// It's safe because PostCSS guarantees that all node types with `.parent`
		// form a tree ending in Root, and we stop at Rule nodes only.
		parent = parent.parent as any;
	}

	return null;
};

/**
 * Checks whether the given BEM entity is present in the current selector.
 *
 * @param   entity   The BEM entity to check.
 *
 * @returns          `true` if the entity is present, otherwise `false`.
 */
const appearsInSource = (entity: BemEntity) => {
	if (entity.block.sourceRange) return true;
	if (entity.element?.sourceRange) return true;
	if (entity.modifierName?.sourceRange) return true;
	if (entity.modifierValue?.sourceRange) return true;

	return false;
};

/**
 * Builds all valid BEM chains originating from the given rule or at-rule.
 *
 * Each chain starts with the most specific part of an entity in the current rule
 * and follows its parents, e.g. modifier → element → block.
 *
 * A single suffix can produce several chains when the parent is a selector list.
 * For example, `.card, .panel { &-header {} }` produces one chain per block.
 *
 * @example
 * Input SCSS:
 * ```scss
 * .block {
 *   &__item {
 *     &--mod {}
 *   }
 * }
 * ```
 * Output chain:
 * ```ts
 * [
 *   [
 *     { type: 'modifierName', part: { value: 'mod', ... }, ... },
 *     { type: 'element', part: { value: 'item', ... }, ... },
 *     { type: 'block', part: { value: 'block', ... }, ... },
 *   ]
 * ]
 * ```
 *
 * @param   rule         PostCSS rule or at-rule to analyze.
 * @param   separators   BEM separators used to parse entity parts.
 *
 * @returns              Array of BEM chains found under the given rule.
 */
export const resolveBemChain = (
	rule: Rule | AtRule,
	separators: Separators,
): BemChain[] => {
	const currentEntities = resolveBemEntities({ rule, separators })
		.filter((bemEntity) => appearsInSource(bemEntity));
	if (!currentEntities?.length) return [];

	const collectChains = (bemEntities: BemEntity[], chain: BemChain): BemChain[] => {
		return bemEntities.flatMap((bemEntity) => {
			const [part, type] = getMostSpecificEntityPart(bemEntity);
			const { bemSelector: selector, sourceContext } = bemEntity;

			const currentChain = [
				...chain,
				{ type, part, selector, rule: bemEntity.rule },
			];

			const parentBemEntities = (getParentBemEntities(bemEntity.rule, separators) ?? [])
				.filter((parentEntity) => {
					if (!selector.startsWith(parentEntity.bemSelector)) return false;

					// A suffix on `&` can extend a modifier or utility class in a compound selector.
					// In `.foo.foo--theme { &--dark {} }`, the suffix extends `.foo--theme`.
					// Matching by prefix alone would also link `.foo--theme--dark` to `.foo`.
					if (sourceContext !== null && sourceContext !== parentEntity.sourceContext) return false;

					// In `&__title`, the element's source range covers just `title`.
					// Requiring `&` in that range would drop the link to the block.
					const [, parentType] = getMostSpecificEntityPart(parentEntity);
					if (type !== parentType || selector === parentEntity.bemSelector) return true;
					if (!part.sourceRange) return false;

					const { raw } = getRuleContentMeta(bemEntity.rule);
					// Both `&-bar` and `.foo-bar` resolve to the same class under `.foo`.
					// Only a fragment starting with `&`, `#{&}` or `#{ & }` extends the parent name.
					return /^(?:&|#\{\s*&\s*\})/u.test(raw.slice(...part.sourceRange));
				});

			// In `.bar { .foo { &__item {} } }`, the chain is `.foo__item` → `.foo`.
			// The same boundary applies when `@at-root .foo` introduces the inner block.
			if (isEmpty(parentBemEntities)) return [currentChain];
			return collectChains(parentBemEntities, currentChain);
		});
	};

	return collectChains(currentEntities, []);
};
