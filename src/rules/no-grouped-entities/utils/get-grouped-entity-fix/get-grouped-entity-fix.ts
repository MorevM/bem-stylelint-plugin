import { isEmpty, isUndefined } from '@morev/utils';
import { findBemSibling, resolveSimpleClass } from '#modules/bem/utils/find-bem-sibling/find-bem-sibling';
import { isAtRule, isDeclaration, isRoot, isRule } from '#modules/postcss';
import { isStylelintDirective } from '#modules/rule-utils';
import { parseSelectors, selectorNodesToString } from '#modules/selectors';
import type { AtRule, Rule } from 'postcss';
import type { Separators } from '#modules/shared';

/**
 * Conditions shared by all groups in one stylesheet.
 */
type FixOptions = {
	/**
	 * Separators used to distinguish different elements of the same block.
	 */
	separators: Separators;

	/**
	 * Only SCSS can append a suffix directly to the parent selector.
	 */
	isScss: boolean;

	/**
	 * Whether a directive protects any part of a rule from edits.
	 */
	isDisabled: (node: Rule) => boolean;

	/**
	 * In strict mode, track full selectors, including those created by earlier splits.
	 * Default mode keeps branches without a separate owner together.
	 */
	standaloneSelectors?: Set<string>;
};

/**
 * Resolve a single SCSS class followed by any number of literal parent suffixes.
 * A list at any level could expand one suffix into several unrelated selectors.
 *
 * @param   group    Rule containing the shared declarations.
 * @param   isScss   Whether the stylesheet supports parent suffixes.
 *
 * @returns          Parent class, an empty string for flat rules, or `undefined` for unsupported nesting.
 */
const getParentSelector = (group: Rule, isScss: boolean) => {
	const ancestors: string[] = [];
	let { parent } = group;
	while (parent && !isRoot(parent)) {
		if (isRule(parent)) {
			if (!isScss || parent.raws.selector) return;
			ancestors.push(parent.selector);
		} else if (!isAtRule(parent, ['media', 'supports', 'container', 'layer'])) {
			return;
		}
		parent = parent.parent;
	}

	let selector = '';
	for (const ancestor of ancestors.reverse()) {
		const resolved = resolveSimpleClass(ancestor, selector);
		if (!resolved) return;
		selector = resolved;
	}
	return selector;
};

const hasOnlyDeclarations = (rule: Rule) => !rule.raws.selector && !rule.raws.between?.trim()
	&& rule.nodes.every((child) => isDeclaration(child) && !('nodes' in child) && !child.prop.startsWith('$'));

/**
 * Plan the entire group before editing it. Removing just one branch could silence
 * another diagnostic by leaving that entity alone with two separate declaration lists.
 *
 * @param   node        Authored group that owns the shared declarations.
 * @param   selectors   Authored branches mapped to their resolved selectors, limited to repeats in default mode.
 * @param   options     Syntax, BEM separators and disabled regions for this stylesheet.
 *
 * @returns             One deferred edit shared by all reports, if every move is safe.
 */
export const getGroupedEntityFix = (node: Rule | AtRule, selectors: Map<string, string>, options: FixOptions) => {
	if (!isRule(node) || !node.first || !hasOnlyDeclarations(node)) return;
	if (options.isDisabled(node) || isStylelintDirective(node.prev())) return;
	const parent = getParentSelector(node, options.isScss);
	if (isUndefined(parent)) return;

	// Sass can evaluate a reference to `&`, a variable or a function differently
	// when the group changes or its declarations are evaluated a second time.
	if (options.isScss && node.nodes.some((child) => /[$&(]|#\{/u.test(child.toString()))) return;

	const { selector } = node;
	if (isEmpty(selectors) || selector.includes('#{')) return;
	const { standaloneSelectors } = options;
	// Commas inside functional pseudo-classes or attribute values belong to the branch.
	const branches = parseSelectors(selector).map((nodes) => selectorNodesToString(nodes, { trim: false }));
	if (branches.length < 2 || branches.join(',') !== selector) return;

	const remaining: string[] = [];
	const moves: Array<NonNullable<ReturnType<typeof findBemSibling>>> = [];
	const seen = new Set<string>();
	for (const branch of branches) {
		const source = branch.trim();
		if (!source || seen.has(source)) return;
		seen.add(source);
		const resolved = selectors.get(source);
		if (!resolved || (standaloneSelectors && !standaloneSelectors.has(resolved))) {
			remaining.push(branch);
			continue;
		}

		const move = findBemSibling(node, source, parent, {
			separators: options.separators,
			canVisit: (sibling) => hasOnlyDeclarations(sibling) && !options.isDisabled(sibling),
		});
		if (!move) return;
		moves.push(move);
	}
	for (const source of selectors.keys()) {
		if (!seen.has(source)) return;
	}

	return () => {
		if (!node.parent || node.selector !== selector) return;
		for (const { rule, shouldPrepend } of moves) {
			const declarations = node.nodes.map((child) => child.clone());
			if (!rule.first) {
				rule.raws.after = node.raws.after;
				rule.raws.semicolon = node.raws.semicolon;
			}
			if (shouldPrepend) rule.prepend(...declarations);
			else rule.append(...declarations);
		}

		if (isEmpty(remaining)) {
			// PostCSS transfers leading whitespace only when removing a child of the stylesheet root.
			const next = node.next();
			if (node.parent.first === node && next) next.raws.before = node.raws.before;
			node.remove();
			return;
		}
		if (!standaloneSelectors) {
			node.selector = remaining.join(',').trim();
			return;
		}

		// Keep new rules together at the group's position. No declaration crosses another rule.
		const [first, ...rest] = remaining;
		node.selector = first.trim();
		// The first child's leading whitespace comes from the opening brace.
		// Its next sibling shows how the author separates rules.
		const next = node.next();
		const before = isEmpty(node.raws.before) || (node.parent.first === node && isRule(next))
			? next?.raws.before ?? node.raws.after
			: node.raws.before;
		let previous = node;
		for (const branch of rest) {
			previous = previous.cloneAfter({ selector: branch.trim() });
			previous.raws.before = before;
		}
		for (const resolved of selectors.values()) standaloneSelectors.add(resolved);
	};
};
