import selectorParser from 'postcss-selector-parser';
import { serializeLocalConditions } from '#modules/selectors/serialize-local-conditions/serialize-local-conditions';
import { normalizeSelectorWhitespace } from '#modules/shared';
import type { Nesting } from 'postcss-selector-parser';

const parser = selectorParser();

/**
 * Builds a comparison key for one local branch relative to a shared BEM base.
 *
 * @param   value   Selector branch containing `&` in place of its BEM base.
 *
 * @returns         The normalized BEM suffix and conditions, or undefined for unsupported syntax.
 */
export const normalizeAllowedBranch = (value: string) => {
	try {
		const root = parser.astSync(normalizeSelectorWhitespace(value));
		const [branch] = root.nodes;
		if (root.nodes.length !== 1 || ('trailingComma' in root && root.trailingComma)) return undefined;
		if (branch.nodes.some((node) => node.type === 'combinator')) return undefined;

		const anchors: Nesting[] = [];
		root.walkNesting((node) => { anchors.push(node); });
		const [anchor] = anchors;
		if (anchors.length !== 1 || anchor.parent !== branch) return undefined;

		const next = branch.at(branch.index(anchor) + 1);
		const suffix = next?.type === 'tag' ? next : undefined;
		const conditions = branch.nodes.filter((node) => node !== anchor && node !== suffix);
		return JSON.stringify([suffix?.value ?? '', serializeLocalConditions(conditions)]);
	} catch {
		return undefined;
	}
};
