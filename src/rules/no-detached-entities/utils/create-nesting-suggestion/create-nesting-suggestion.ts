import { isEmpty } from '@morev/utils';
import type { NestingSuggestion } from '../../no-detached-entities.schema.ts';
import type { Owner } from '../../no-detached-entities.types.ts';

/**
 * Expresses a nesting step relative to its BEM ancestor when the selector allows it.
 * A qualifier before the target, as in `button.card:hover`, needs the full selector.
 *
 * @param   selector   Resolved selector of the current step.
 * @param   parent     Enclosing entity or previous step in the suggested path.
 *
 * @returns            Selector to display at this nesting level.
 */
const relativeSelector = (selector: string, parent?: string) => {
	if (!parent || !selector.startsWith(parent)) return selector;
	return `&${selector.slice(parent.length)}`;
};

/**
 * Selects the nesting steps to display while keeping the resolved callback arguments intact.
 *
 * @param   selector            Resolved local selector, including extensions.
 * @param   owners              Allowed immediate parents.
 * @param   path                Suggested chain of owners, excluding the target.
 * @param   enclosing           BEM ancestor that already encloses the target in SCSS.
 * @param   hasMultipleOwners   Whether the parent list expands to different BEM entities.
 *
 * @returns                     Unquoted selectors and declaration lines for the message.
 */
export const createNestingSuggestion = (
	selector: string,
	owners: readonly Owner[],
	path: readonly Owner[],
	enclosing?: string,
	hasMultipleOwners = false,
): NestingSuggestion => {
	const start = enclosing ? path.findIndex((owner) => owner.selector === enclosing) + 1 : 0;
	const remaining = start ? path.slice(start) : path;

	// Under `.card, .button`, keep the failing block identifiable even when it already encloses the target.
	const relativeTo = hasMultipleOwners ? undefined : enclosing;
	const chain = remaining.map((step, index) => ({
		...step,
		selector: relativeSelector(step.selector, remaining[index - 1]?.selector ?? relativeTo),
	}));

	// Creating missing wrappers can change which parent the configured policy requires.
	const parent = remaining.at(-1) ?? (owners.length === 1 ? owners[0] : undefined);
	const target = relativeSelector(selector, parent?.selector ?? relativeTo);
	return {
		// Name a condition as `:hover` in prose and show its nested form `&:hover` in the path.
		target: target.replace(/^&(?=[#.:[])/u, ''),
		parents: isEmpty(chain)
			? owners.map((owner) => ({ ...owner, selector: relativeSelector(owner.selector, relativeTo) }))
			: chain.slice(-1),
		steps: chain.length > 1 ? [...chain, { selector: target }] : [],
	};
};
