import { resolveBemSelectorTarget } from '#modules/bem';
import type parser from 'postcss-selector-parser';
import type { BemOptions } from '#modules/bem';

/**
 * Accepts the most specific class only when every other direct BEM class
 * is the same entity or an ancestor in its modifier chain.
 *
 * @param   nodes        Resolved selector or lexical parent.
 * @param   bemOptions   BEM separators and utility classification.
 *
 * @returns              The unique nesting target and its possible modifier ancestors.
 */
export const resolveNestingTarget = <Node extends parser.Node>(nodes: Node[], bemOptions: BemOptions) => {
	const target = resolveBemSelectorTarget(nodes, bemOptions);
	if (target.status !== 'resolved') return target;

	const { entity, compound } = target;
	const ancestorEntitySelectors = new Set<string>();
	if (entity.modifierName) {
		const base = entity.block.selector + (entity.element?.selector ?? '');
		ancestorEntitySelectors.add(base);
		if (entity.modifierValue) ancestorEntitySelectors.add(base + entity.modifierName.selector);
	}

	for (const node of compound) {
		if (node.type !== 'class' || node === target.entityNode) continue;
		const selector = `.${node.value}`;
		if (selector === entity.bemSelector || ancestorEntitySelectors.has(selector)) continue;
		if (!bemOptions.isUtilityClass?.(node.value)) return { status: 'unknown' } as const;
	}

	return { ...target, ancestorEntitySelectors };
};
