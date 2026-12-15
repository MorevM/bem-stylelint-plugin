import { isEmpty, isString, rangeIncludes } from '@morev/utils';
import { isAtRule, isComment, isDeclaration, isRoot, isRule, resolveSassDeclarations } from '#modules/postcss';
import { hasStylelintDirective } from '#modules/rule-utils';
import { normalizeSassMemberName } from '#modules/sass';
import type { ChildNode, Rule } from 'postcss';
import type { DisabledRange } from 'stylelint';
import type { Violation } from '../../no-chained-entities.types.ts';

/**
 * With `$b: #{&}` under `.card, .panel`, appending text to `#{$b}__title` changes only
 * the last branch, while Sass applies a nested `&-icon` to both branches.
 *
 * @param   parent     Rule whose selector would be repeated.
 * @param   variable   Interpolated Sass variable including the dollar sign.
 *
 * @returns            Whether the block supplies a single stable selector.
 */
const isBlockReference = (parent: Rule, variable: string): boolean => {
	const block = parent.parent;
	if (!isRule(block) || !isRoot(block.parent) || !/^\.[\w-]+$/u.test(block.selector)) return false;
	for (const child of block.nodes) {
		if (child === parent) break;
		if (isAtRule(child)) return false;
	}

	const { variables } = resolveSassDeclarations(block, { context: block.selector, stopBefore: parent });
	return variables[normalizeSassMemberName(variable)] === block.selector;
};

/**
 * Suffix each authored branch, keeping context such as `.theme` in `.theme &__title`.
 * Selectors above this pair stay in place and can themselves be lists.
 *
 * @param   parent     Direct parent of the suffix rule.
 * @param   suffix     Text immediately following the child's `&`.
 * @param   expected   Complete BEM names suggested for this rule.
 *
 * @returns            The sibling selector if every branch has a matching suggestion.
 */
const joinSelectors = (parent: Rule, suffix: string, expected: Set<string>) => {
	if (parent.raws.selector) return;
	for (const branch of parent.selectors) {
		const reference = /^#\{\s*(\$[\w-]+)\s*\}([\w-]+)$/u.exec(branch);
		if (reference && !isBlockReference(parent, reference[1])) return;

		// If an outer split stayed put, joining `&-text` and `&-icon` would still leave
		// a split `&-text-icon` where the diagnostic requires `&__title-text-icon`.
		const target = reference ? `&${reference[2]}` : /^(?:\.[\w-]+\s+)*([&.][\w-]+)$/u.exec(branch)?.[1];
		if (!target || !expected.has(target + suffix)) return;
	}

	// All branches end in an identifier. Keep the original commas, line breaks and indentation.
	return parent.selector.replaceAll(/[\w-](?=\s*(?:,|$))/gu, (last) => last + suffix);
};

/**
 * Outdents the moved subtree without touching declaration values or comment text.
 *
 * @param   rule     Rule moving up one nesting level.
 * @param   parent   Original parent whose closing brace gives the destination indentation.
 */
const outdent = (rule: Rule, parent: Rule) => {
	const indent = /\n([\t ]*)$/u;
	const from = indent.exec(rule.raws.before ?? '')?.[1];
	const to = indent.exec(parent.raws.after ?? '')?.[1] ?? indent.exec(parent.raws.before ?? '')?.[1] ?? '';
	if (!from || !from.startsWith(to) || from === to) return;

	const shiftIndent = (value: string) => value.replaceAll(`\n${from}`, () => `\n${to}`);
	const shift = ({ raws }: ChildNode) => {
		raws.before &&= shiftIndent(raws.before);
		if (isString(raws.after)) raws.after = shiftIndent(raws.after);
	};
	shift(rule);
	rule.walk(shift);
};

/**
 * Moving the last rule preserves output order. Every diagnostic for its selector
 * shares the same callback, including on Stylelint versions with a single fix pass.
 *
 * @param   violations                 Reports for one authored rule.
 * @param   disabledRanges             Disabled lines for all rules in the stylesheet.
 * @param   shouldRemoveEmptyParents   Replace the parent if the moved rule was its only child.
 *
 * @returns                            A deferred move when the suffix can safely become a sibling.
 */
export const getChainedEntityFix = (
	violations: Array<Pick<Violation, 'node' | 'actual' | 'expected'>>,
	disabledRanges: DisabledRange[],
	shouldRemoveEmptyParents = false,
): (() => void) | undefined => {
	const { node, actual } = violations[0];
	if (!isRule(node) || node.selector !== actual || node.raws.selector || !/^&[\w-]+$/u.test(actual)) return;
	const { parent } = node;
	if (!isRule(parent) || parent.last !== node) return;

	// Imports can introduce bindings too. Only literal declarations can safely leave an unknown scope.
	const canHaveBindings = parent.nodes.some((child) =>
		isAtRule(child) || (isDeclaration(child) && child.prop.startsWith('$')));
	if (canHaveBindings) {
		if (parent.selector.includes('#{')) return;
		const hasOnlyLiterals = node.nodes.every((child) =>
			isDeclaration(child) && !('nodes' in child) && /^[\w-]+\s*:\s*[\w #%\-.]+$/u.test(child.toString()));
		if (!hasOnlyLiterals) return;
	}

	// A leading comment could describe the suffix. A trailing one could belong to its parent.
	if (isComment(node.prev()) || hasStylelintDirective(parent)) return;
	// PostCSS stores comments between the selector and the opening brace in the header.
	if (/\bstylelint-|#\{/u.test(node.raws.between ?? '')) return;
	const next = parent.next();
	if (isComment(next) && !next.raws.before?.includes('\n')) return;

	// A line directive outside the parent can still cover its opening or closing line.
	// Ranges enclosing the entire parent will also enclose the new sibling.
	const start = parent.source?.start?.line ?? 0;
	const end = parent.source?.end?.line ?? start;
	const isInside = (line: number) => rangeIncludes(line, [[start, end]]);
	if (disabledRanges.some((range) => isInside(range.start) || (range.end && isInside(range.end)))) return;

	const selector = joinSelectors(parent, actual.slice(1), new Set(violations.map(({ expected }) => expected)));
	if (!selector) return;

	return () => {
		if (node.parent !== parent) return;
		node.selector = selector;
		outdent(node, parent);
		node.remove();
		if (isEmpty(parent.nodes)) {
			// A comment between the selector and the opening brace belongs to the parent.
			if (shouldRemoveEmptyParents && !parent.raws.between?.trim()) {
				node.raws.before = parent.raws.before;
				parent.replaceWith(node);
				return;
			}
			parent.raws.after = '';
		}

		// PostCSS would otherwise drop the semicolon of a newly trailing declaration or import.
		if (isDeclaration(parent.last) || (isAtRule(parent.last) && !parent.last.nodes)) parent.raws.semicolon = true;
		parent.after(node);
	};
};
