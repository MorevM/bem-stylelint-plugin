import { isString } from '@morev/utils';
import { hasDistinctMatches } from '#modules/shared';
import { normalizeLocalSelector } from '../normalize-local-selector/normalize-local-selector.ts';
import type { SelectorBranches, SelectorSetMatcher } from '../../order.types.ts';

/**
 * Collects the normalized choices for each required branch.
 *
 * @param   selectors   Local branches and alternative groups with validated selector syntax.
 *
 * @returns             One list of alternatives per requirement.
 */
export const normalizeSelectorBranches = (selectors: SelectorBranches) => selectors.map((entry) => {
	const choices = isString(entry) ? [entry] : entry;
	return choices.map((value) => normalizeLocalSelector(value)!);
});

/**
 * Normalizes a selector-set requirement for matching and comparing rule matchers.
 *
 * @param   matcher   Branch and count constraints from the configuration.
 *
 * @returns           Required branches and the effective inclusive bounds.
 */
export const prepareSelectorSet = (matcher: SelectorSetMatcher['selectorSet']) => {
	const branches = normalizeSelectorBranches(matcher.equals ?? matcher.includes ?? []);
	const size = matcher.equals?.length ?? matcher.size;
	return {
		branches,
		minSize: size ?? Math.max(matcher.minSize ?? 1, branches.length),
		maxSize: size ?? matcher.maxSize ?? Infinity,
	};
};

/**
 * Checks whether a second matcher preserves every branch and count constraint of the first.
 *
 * @param   broad    Matcher whose requirements must be preserved.
 * @param   narrow   Matcher that may restrict the available choices.
 *
 * @returns          Whether the second matcher is at least as specific as the first.
 */
export const coversSelectorSet = (
	broad: ReturnType<typeof prepareSelectorSet>, narrow: ReturnType<typeof prepareSelectorSet>,
) => {
	if (broad.minSize > narrow.minSize || broad.maxSize < narrow.maxSize) return false;
	// A narrower requirement guarantees a branch only if every one of its choices qualifies.
	return hasDistinctMatches(broad.branches.map((choices) => {
		return narrow.branches.filter((group) => group.every((branch) => choices.includes(branch)));
	}));
};

/**
 * Matches a rule's complete local branches against an exact or inclusive set.
 *
 * @param   matcher     Authored or prepared selector-set requirement.
 * @param   selectors   Normalized distinct branches belonging to one family.
 * @param   size        Distinct branch count, also available for selectors without a local BEM family.
 *
 * @returns             Whether the rule satisfies the set requirement.
 */
export const matchesSelectorSet = (
	matcher: SelectorSetMatcher['selectorSet'] | ReturnType<typeof prepareSelectorSet>,
	selectors: readonly string[],
	size = selectors.length,
) => {
	const required = 'branches' in matcher ? matcher : prepareSelectorSet(matcher);
	if (size < required.minSize || size > required.maxSize) return false;
	if (required.branches.every((choices) => choices.length === 1)) {
		return required.branches.every(([branch]) => selectors.includes(branch));
	}
	return hasDistinctMatches(required.branches, new Set(selectors));
};
