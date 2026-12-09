import { parseBemClassName } from '#modules/bem/utils/parse-bem-class-name/parse-bem-class-name';
import { getPartSourceRange, getRawClassRange } from '#modules/selectors';
import type { AtRule, Rule } from 'postcss';
import type { ClassName } from 'postcss-selector-parser';
import type { BemEntity, BemEntityPart, EntityType } from '#modules/bem/types';
import type { ResolvedSelectorReplacement } from '#modules/selectors';
import type { Separators } from '#modules/shared';

/**
 * Parameters for parsing a BEM class node into structured entity parts.
 */
type Options = {
	/**
	 * Selector node representing the class.
	 */
	node: ClassName;

	/**
	 * Transformations from the authored selector branch to its resolved text.
	 */
	replacements: ResolvedSelectorReplacement[];

	/**
	 * Start of the selector branch within the rule header.
	 */
	offset: number;

	/**
	 * PostCSS rule or at-rule that contains the selector.
	 */
	rule: Rule | AtRule;

	/**
	 * Custom separators used in BEM notation.
	 */
	separators: Separators;
};

/**
 * Extracts BEM entity parts from a class selector node using configured separators.
 *
 * @param   options   Parsing context, including node, rule, separators, and source offset.
 *
 * @returns           Parsed BEM entity or `null` if the class doesn't match the BEM pattern.
 */
export const parseBemEntities = (options: Options): Partial<BemEntity> | null => {
	const { node, rule, separators, replacements, offset } = options;
	const separatorsMap: Record<EntityType, string> = {
		block: '.',
		element: separators.element,
		modifierName: separators.modifier,
		modifierValue: separators.modifierValue,
	};

	const entityParts = parseBemClassName(node.value, separators);
	if (!entityParts) return null;
	const rawName = node.toString().trimStart().slice(1);
	const nameStart = node.sourceIndex + 1;

	/**
	 * Resolves and enriches metadata for a specific BEM part.
	 *
	 * @param   type   BEM entity type.
	 *
	 * @returns        Structured representation of the part,
	 *                 including source range and selector segment.
	 */
	const resolveEntityPart = (type: EntityType): BemEntityPart | undefined => {
		if (!entityParts[type]) return;

		const { value, indices } = entityParts[type];
		const [start, end] = rawName.includes('\\') ? getRawClassRange(rawName, ...indices) : indices;
		const sourceRange = getPartSourceRange(nameStart + start, nameStart + end, replacements, offset);

		const separator = separatorsMap[type];
		const selector = `${separator}${value}`;

		return { type, value, separator, selector, sourceRange };
	};

	const block = resolveEntityPart('block')!;
	const element = resolveEntityPart('element');
	const modifierName = resolveEntityPart('modifierName');
	const modifierValue = resolveEntityPart('modifierValue');

	// Reconstruct full BEM selector in canonical order:
	// block > [element] > [modifier(s)]
	const bemSelector = [block, element, modifierName, modifierValue]
		.filter(Boolean).map((part) => part.selector).join('');

	return { rule, bemSelector, block, element, modifierName, modifierValue };
};
