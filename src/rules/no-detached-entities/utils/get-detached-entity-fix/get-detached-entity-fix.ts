import { isEmpty } from '@morev/utils';
import { Rule } from 'postcss';
import { findBemSibling, resolveSimpleClass } from '#modules/bem/utils/find-bem-sibling/find-bem-sibling';
import { getIndentStep, isAtRule, isComment, isDeclaration, isRoot, isRule } from '#modules/postcss';
import { hasStylelintDirective, isStylelintDirective } from '#modules/rule-utils';
import type { AtRule } from 'postcss';
import type { DisabledRange } from 'stylelint';
import type { Separators } from '#modules/shared';

/**
 * A local condition mapped to its original selector branch.
 */
type DetachedBranch = {
	/**
	 * Full BEM class before conversion to a relative SCSS suffix.
	 */
	selector: string;

	/**
	 * First character of the condition in the authored selector list.
	 */
	index: number;

	/**
	 * Exclusive end of the condition in the authored selector list.
	 */
	endIndex: number;
};

/**
 * Context for finding or creating every parent of a detached state.
 */
type Destination = {
	/**
	 * Full BEM selectors from the outermost wrapper down to the state owner.
	 */
	path: readonly string[];

	/**
	 * Existing selectors and ancestors whose creation would affect another declaration.
	 */
	reserved: Set<string>;

	/**
	 * Delimiters for distinguishing elements of the same block.
	 */
	separators: Separators;

	/**
	 * Earlier parents receive appended states and later ones receive prepended states.
	 */
	direction: -1 | 1;

	/**
	 * Sass can extend a different element with the target's selector.
	 */
	hasExtend: boolean;
};

const hasDisabledLines = (rule: Rule, ranges: DisabledRange[]) => {
	const start = rule.source?.start?.line ?? 0;
	const end = rule.source?.end?.line ?? start;
	return ranges.some((range) => range.start <= end && (range.end ?? Infinity) >= start);
};

// A destination can already hold states moved in this pass. Crossing another
// element with nested rules would require checking each of their targets.
const hasStaticBody = (rule: Rule, allowNested = false): boolean => rule.nodes.every((child) => {
	if (isRule(child)) return allowNested && hasStaticBody(child, true);
	return isComment(child) || (isDeclaration(child) && !child.prop.startsWith('$') && !('nodes' in child));
});

/**
 * Splits a local condition from its entity and preserves the order of competing styles.
 *
 * @param   node             Authored rule with a detached state.
 * @param   branches         All branches in source order, including their condition ranges.
 * @param   enclosing        Resolved SCSS parent, or an empty string for standalone CSS classes.
 * @param   disabledRanges   Directives for any rule that could change scope on newly inserted lines.
 *
 * @returns                  A planner for static conditions, or `undefined` for unsafe sources.
 */
export const getDetachedEntityFix = (
	node: Rule | AtRule,
	branches: readonly DetachedBranch[],
	enclosing: string,
	disabledRanges: DisabledRange[],
) => {
	if (!isRule(node) || node.raws.selector || node.raws.between?.trim()) return;
	if (isEmpty(branches) || branches.length !== node.selectors.length) return;

	const [first] = branches;
	const condition = node.selector.slice(first.index, first.endIndex);
	// A second "&" in :not(&--hidden) would refer to the new wrapper.
	if (!/^[#.:[]/u.test(condition) || /[&\\]|#\{|\/\*/u.test(condition)) return;

	// Removing only the shared suffix preserves the authored comma spacing and line breaks.
	// Every parent must be one class so CSS nesting preserves each branch's specificity.
	const isList = branches.length > 1;
	let wrapper = '';
	let offset = 0;
	for (const branch of branches) {
		const selector = enclosing ? `&${branch.selector.slice(enclosing.length)}` : branch.selector;
		if (resolveSimpleClass(selector, enclosing) !== branch.selector) return;
		const start = branch.index - selector.length;
		const separator = node.selector.slice(offset, start);
		if (offset ? !/^\s*,\s*$/u.test(separator) : start !== 0) return;
		if (node.selector.slice(start, branch.endIndex) !== selector + condition) return;
		wrapper += separator + selector;
		offset = branch.endIndex;
	}
	if (offset !== node.selector.length) return;

	let ancestor = node.parent;
	if (enclosing) {
		// Each SCSS ancestor must supply a single static name.
		if (!isRule(ancestor)) return;
		while (isRule(ancestor)) {
			if (ancestor.raws.selector || !/^[&.][\w-]+$/u.test(ancestor.selector)) return;
			ancestor = ancestor.parent;
		}
	} else {
		// Native nesting can qualify a full class, but cannot concatenate a BEM suffix.
		while (isAtRule(ancestor, ['media', 'supports', 'container', 'layer', 'scope', 'starting-style'])) {
			ancestor = ancestor.parent;
		}
	}
	if (!isRoot(ancestor)) return;

	if (!hasStaticBody(node) || hasStylelintDirective(node) || hasDisabledLines(node, disabledRanges)) return;

	return ({ path, reserved, separators, direction, hasExtend }: Destination) => {
		const selectors = path.length === 1
			? [wrapper]
			: path.map((selector, index) => `&${selector.slice((path[index - 1] ?? enclosing).length)}`);
		if (path.length > 1 && selectors.some((selector) => !/^&[\w-]+$/u.test(selector))) return;

		// Check the entire route before touching the AST. Inside an existing wrapper,
		// only the nearest edge preserves order relative to its declarations and other states.
		const existing: Rule[] = [];
		if (isList ? branches.some(({ selector }) => reserved.has(selector)) : reserved.has(path[0])) {
			if (isStylelintDirective(node.prev())) return;
			const move = findBemSibling(node, selectors[0], enclosing, {
				separators,
				canVisit: (sibling, isDestination) => {
					if (!isDestination && hasExtend) return false;
					if (sibling.raws.selector || sibling.raws.between?.trim()) return false;
					if (hasDisabledLines(sibling, disabledRanges) || hasStylelintDirective(sibling)) return false;
					return hasStaticBody(sibling, isDestination);
				},
			}, direction);
			if (!move) return;
			existing.push(move.rule);
			for (let index = 1; index < path.length && reserved.has(path[index]); index++) {
				const parent = existing[index - 1];
				const edge = move.shouldPrepend ? parent.first : parent.last;
				if (!isRule(edge) || edge.selector !== selectors[index]) return;
				if (edge.raws.selector || edge.raws.between?.trim()) return;
				existing.push(edge);
			}
		}
		if (path.slice(existing.length).some((selector) => reserved.has(selector))) return;

		return () => {
			const { before, between } = node.raws;
			// The first rule at the root has no preceding line break to copy.
			const closing = /\r?\n[\t ]*$/u.exec(before ?? '')?.[0]
				?? (isRoot(node.parent) ? /\r?\n/u.exec(node.source?.input.css ?? '')?.[0] ?? '\n' : undefined);
			const step = getIndentStep(node) || '\t';
			const shouldPrepend = direction === 1;
			if (shouldPrepend) {
				// Keep the gap before the group outside the destination.
				const next = node.next();
				if (next && closing && before !== closing) next.raws.before = before;
			}

			let parent: Rule | undefined;
			let spacing = before;
			for (const [index, selector] of selectors.entries()) {
				const indent = closing ? closing + step.repeat(index) : ' ';
				const outer = existing[index] ?? new Rule({
					selector,
					source: node.source,
					raws: { before: spacing, between, after: indent },
				});
				if (!existing[index]) {
					if (!parent) node.replaceWith(outer);
					else if (shouldPrepend) parent.prepend(outer);
					else parent.append(outer);
					if (isList) branches.forEach((branch) => reserved.add(branch.selector));
					else reserved.add(path[index]);
				} else if (closing && !outer.raws.after?.includes('\n')) {
					outer.raws.after = indent;
					if (outer.first && !outer.first.raws.before?.includes('\n')) outer.first.raws.before = indent + step;
				}
				if (shouldPrepend || !outer.first) spacing = indent;
				spacing = closing ? spacing + step : ' ';
				parent = outer;
			}

			if (shouldPrepend) parent!.prepend(node);
			else parent!.append(node);
			node.selector = `&${condition}`;
			node.raws.before = spacing;
			// Only indent structural whitespace. Declaration values and comment text may span lines.
			const extra = step.repeat(path.length);
			for (const child of node.nodes) {
				if (child.raws.before?.includes('\n')) child.raws.before += extra;
			}
			if (node.raws.after?.includes('\n')) node.raws.after += extra;
		};
	};
};

export type { DetachedBranch };
