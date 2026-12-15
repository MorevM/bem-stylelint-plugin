import { isString } from '@morev/utils';
import { hasDistinctMatches } from '#modules/shared';
import type { AllowedGroups } from '../../no-grouped-entities.schema.ts';

/**
 * Checks the distinct local branches of a selector list against its configured exceptions.
 *
 * @param   groups            Allowed selector sets.
 * @param   branches          Selector branches relative to one shared BEM base.
 * @param   elementBranches   Element branches in a block-relative group. At least one must be required.
 *
 * @returns                   Whether an exception covers the selector list.
 */
export const isAllowedGroup = (
	groups: AllowedGroups,
	branches: ReadonlySet<string>,
	elementBranches?: ReadonlySet<string>,
) => groups.some((group) => {
	const required = 'equals' in group ? group.equals : group.includes;
	const maxSize = 'equals' in group ? required.length : group.maxSize ?? Infinity;
	if (branches.size < required.length || branches.size > maxSize) return false;

	const choices = required.map((entry) => (isString(entry) ? [entry] : entry));
	if (elementBranches && !choices.some((options) => options.some((key) => elementBranches.has(key)))) return false;
	return hasDistinctMatches(choices, branches);
});
