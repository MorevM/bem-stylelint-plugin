import { isEmpty } from '@morev/utils';
import { DEFAULT_SEPARATORS } from '#modules/bem';
import { toRegExp } from '#modules/shared';
import type { BemOptions } from '#modules/bem';
import type { PluginGlobals } from '#modules/meta';

/**
 * Compile utility patterns once per stylesheet and rule, before resolving selectors.
 *
 * @param   options                  Shared or local naming options.
 * @param   options.separators       Custom separators between BEM name parts.
 * @param   options.utilityClasses   Patterns matched before splitting a class name.
 *
 * @returns                          BEM parsing settings with separator defaults applied.
 */
export const createBemOptions = ({ separators, utilityClasses }: PluginGlobals): BemOptions => {
	const resolvedSeparators = {
		element: separators?.element ?? DEFAULT_SEPARATORS.element,
		modifier: separators?.modifier ?? DEFAULT_SEPARATORS.modifier,
		modifierValue: separators?.modifierValue ?? DEFAULT_SEPARATORS.modifierValue,
	};
	if (!utilityClasses || isEmpty(utilityClasses)) return { separators: resolvedSeparators };

	const patterns = utilityClasses.map((entry) => toRegExp(entry, { allowWildcard: true }));
	return {
		separators: resolvedSeparators,
		isUtilityClass: (name) => patterns.some((pattern) => name.search(pattern) !== -1),
	};
};
