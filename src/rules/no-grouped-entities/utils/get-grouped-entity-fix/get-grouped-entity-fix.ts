import { isEmpty, isUndefined } from '@morev/utils';
import { parseBemClassName } from '#modules/bem';
import { isAtRule, isDeclaration, isRoot, isRule } from '#modules/postcss';
import { isStylelintDirective } from '#modules/rule-utils';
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
	 * In strict mode, track separate owners, including those created by earlier splits.
	 * Default mode keeps branches without a separate owner together.
	 */
	standaloneTargets?: Set<string>;
};

const simpleClass = /^\.(?:-?[a-z_]|--)[\w-]*$/iu;

const resolveClass = (selector: string, parent: string) => {
	if (!parent) return simpleClass.test(selector) ? selector : undefined;
	return /^&[\w-]+$/u.test(selector) ? parent + selector.slice(1) : undefined;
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
		const resolved = resolveClass(ancestor, selector);
		if (!resolved) return;
		selector = resolved;
	}
	return selector;
};

const hasOnlyDeclarations = (rule: Rule) => !rule.raws.selector && !rule.raws.between?.trim()
	&& rule.nodes.every((child) => isDeclaration(child) && !('nodes' in child) && !child.prop.startsWith('$'));

/**
 * A utility class can coexist with the target.
 * Only different elements of the same block are assumed to be mutually exclusive.
 *
 * @param   group      Rule containing the shared declarations.
 * @param   selector   Exact class that must receive those declarations.
 * @param   parent     Class to substitute for the SCSS parent reference.
 * @param   options    BEM separators and disabled regions for this stylesheet.
 *
 * @returns            A reachable sibling and the insertion order, if one exists.
 */
const findDestination = (group: Rule, selector: string, parent: string, options: FixOptions) => {
	if (!group.parent) return;
	const target = parseBemClassName(selector.slice(1), options.separators);
	const siblings = group.parent.nodes;
	const start = siblings.indexOf(group);
	const search = (step: -1 | 1) => {
		for (let index = start + step; index >= 0 && index < siblings.length; index += step) {
			const sibling = siblings[index];
			if (!isRule(sibling) || !hasOnlyDeclarations(sibling) || options.isDisabled(sibling)) return;
			const resolved = resolveClass(sibling.selector, parent);
			if (resolved === selector) {
				if (isStylelintDirective(sibling.prev())) return;
				return { rule: sibling, shouldPrepend: step === 1 };
			}

			if (!target?.element || !resolved) return;
			const other = parseBemClassName(resolved.slice(1), options.separators);
			if (!other?.element || other.block?.value !== target.block?.value
				|| other.element.value === target.element.value) return;
		}
	};
	return search(-1) ?? search(1);
};

/**
 * Plan the entire group before editing it. Removing just one branch could silence
 * another diagnostic by leaving that entity alone with two separate declaration lists.
 *
 * @param   node      Authored group that owns the shared declarations.
 * @param   targets   Repeated targets in default mode, or every target in strict mode.
 * @param   options   Syntax, BEM separators and disabled regions for this stylesheet.
 *
 * @returns           One deferred edit shared by all reports, if every move is safe.
 */
export const getGroupedEntityFix = (node: Rule | AtRule, targets: string[], options: FixOptions) => {
	if (!isRule(node) || !node.first || !hasOnlyDeclarations(node)) return;
	if (options.isDisabled(node) || isStylelintDirective(node.prev())) return;
	const parent = getParentSelector(node, options.isScss);
	if (isUndefined(parent)) return;

	// Sass can evaluate a reference to `&`, a variable or a function differently
	// when the group changes or its declarations are evaluated a second time.
	if (options.isScss && node.nodes.some((child) => /[$&(]|#\{/u.test(child.toString()))) return;

	const { selector } = node;
	const { standaloneTargets } = options;
	const toMerge = standaloneTargets ? targets.filter((target) => standaloneTargets.has(target)) : targets;
	const remaining: string[] = [];
	const moves: Array<NonNullable<ReturnType<typeof findDestination>>> = [];
	const seen = new Set<string>();
	for (const branch of selector.split(',')) {
		const resolved = resolveClass(branch.trim(), parent);
		if (!resolved || seen.has(resolved)) return;
		seen.add(resolved);
		if (!toMerge.includes(resolved)) {
			remaining.push(branch);
			continue;
		}

		const move = findDestination(node, resolved, parent, options);
		if (!move) return;
		moves.push(move);
	}
	if (moves.length !== toMerge.length) return;
	if (standaloneTargets && seen.size !== targets.length) return;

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
		if (!standaloneTargets) {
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
		for (const target of targets) standaloneTargets.add(target);
	};
};
