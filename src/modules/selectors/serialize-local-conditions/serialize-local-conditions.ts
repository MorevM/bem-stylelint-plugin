import { isPseudoElementNode } from '#modules/postcss/is-pseudo-element-node/is-pseudo-element-node';
import type parser from 'postcss-selector-parser';

/**
 * Serializes local conditions in canonical order, with one string per selector node.
 * Type selectors stay at the start, and pseudo-elements separate conditions on different subjects.
 *
 * @param   nodes   Conditions parsed from a selector with normalized whitespace.
 *
 * @returns         Condition tokens retaining duplicates and functional pseudo arguments.
 */
export const serializeLocalConditions = (nodes: readonly parser.Node[]) => {
	const parts: string[] = [];
	let conditions: string[] = [];
	for (const node of nodes) {
		if (isPseudoElementNode(node)) {
			parts.push(...conditions.toSorted(), node.toString().replace(/^:+/u, '::'));
			conditions = [];
		} else if (node.type === 'tag' || node.type === 'universal') {
			parts.push(node.toString());
		} else {
			conditions.push(node.toString());
		}
	}

	return [...parts, ...conditions.toSorted()];
};
