import { isUndefined } from '@morev/utils';

/**
 * Checks whether each requirement can take a different candidate, even when their choices overlap.
 *
 * @param   choices     Candidates for each requirement, compared by identity.
 * @param   available   Restricts the choices to candidates present in the input.
 *
 * @returns             Whether all requirements can be satisfied at once.
 */
export const hasDistinctMatches = <T>(choices: ReadonlyArray<readonly T[]>, available?: ReadonlySet<T>) => {
	const assigned = new Map<T, number>();
	const canAssign = (index: number, visited: Set<T>): boolean => {
		for (const candidate of choices[index]) {
			if ((available && !available.has(candidate)) || visited.has(candidate)) continue;
			visited.add(candidate);

			// An earlier requirement can take another alternative and free this candidate.
			const previous = assigned.get(candidate);
			if (!isUndefined(previous) && !canAssign(previous, visited)) continue;

			assigned.set(candidate, index);
			return true;
		}
		return false;
	};

	return choices.every((_, index) => canAssign(index, new Set()));
};
