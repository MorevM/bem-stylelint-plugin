import { isString, isUndefined } from '@morev/utils';
import type { AllowedGroups } from '../../no-grouped-entities.schema';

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
	if (elementBranches && !required.some((branch) => {
		return isString(branch) ? elementBranches.has(branch) : branch.some((key) => elementBranches.has(key));
	})) return false;

	const assigned = new Map<string, number>();
	const canAssignBranch = (requirementIndex: number, visited: Set<string>): boolean => {
		const requirement = required[requirementIndex];
		const alternatives = isString(requirement) ? [requirement] : requirement;
		for (const branch of alternatives) {
			if (!branches.has(branch) || visited.has(branch)) continue;
			visited.add(branch);

			// An earlier requirement can take another alternative and free this branch.
			const previous = assigned.get(branch);
			if (!isUndefined(previous) && !canAssignBranch(previous, visited)) continue;

			assigned.set(branch, requirementIndex);
			return true;
		}
		return false;
	};

	return required.every((_, index) => canAssignBranch(index, new Set()));
});
