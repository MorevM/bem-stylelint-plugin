import { BEM_ENTITIES } from '../../constants.ts';
import type { Separators } from '#modules/shared';
import type { EntityType } from '../../types.ts';

/**
 * Splits a resolved class name into BEM names with half-open ranges relative to the name (without its dot).
 *
 * @param   className    Class value from the selector parser.
 * @param   separators   Configured delimiters between BEM names.
 *
 * @returns              Named parts with their positions, or `null` for an empty class.
 */
export const parseBemClassName = (className: string, separators: Separators) => {
	const bemRegExp = new RegExp(
		`^(?<block>.+?)(?=${separators.element}|${separators.modifier}|$)`
		+ `(?:${separators.element}(?<element>.+?)(?=${separators.modifier}|$))?`
		+ `(?:${separators.modifier}(?<modifierName>.+?)(?=${separators.modifierValue}|$))?`
		+ `(?:${separators.modifierValue}(?<modifierValue>.+))?`,
		'd',
	);

	const match = bemRegExp.exec(className);
	if (!match) return null;

	const parts: Partial<Record<EntityType, { value: string; indices: [number, number] }>> = {};
	for (const type of BEM_ENTITIES) {
		const value = match.groups?.[type];
		const indices = match.indices?.groups?.[type];
		if (value !== undefined && indices) parts[type] = { value, indices };
	}
	return parts;
};
