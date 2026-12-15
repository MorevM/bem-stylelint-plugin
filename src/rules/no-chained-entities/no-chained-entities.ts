import { fileExtension, isEmpty, tsObject } from '@morev/utils';
import { resolveBemChain } from '#modules/bem';
import { getRuleContentMeta, isAtRule, isRule } from '#modules/postcss';
import { createRule, extractSeparators, isSassSyntax, mergeMessages } from '#modules/rule-utils';
import { schema } from './no-chained-entities.schema.ts';
import { getChainedEntityFix } from './utils/get-chained-entity-fix/get-chained-entity-fix.ts';
import type { Root } from 'postcss';
import type { Separators } from '#modules/shared';
import type { RepeatingGroup, RepeatingGroupItem, Violation } from './no-chained-entities.types.ts';

/**
 * Generates a standardized violation message for a chained BEM entity.
 *
 * @param   type       BEM entity type (e.g. "element", "modifier value").
 * @param   actual     The actual (invalid) selector fragment.
 * @param   expected   The expected flat-form selector.
 *
 * @returns            Formatted linting message.
 */
const createMessage = (type: string, actual: string, expected: string) =>
	`Unexpected chained BEM ${type} "${actual}". Move it to the parent level as "${expected}"`;

/**
 * Traverses the CSS AST and collects groups of repeated BEM entities of the same type
 * that are chained using `&` (e.g., `&__element { &-item {} }`,).
 *
 * @param   root         PostCSS root node.
 * @param   separators   BEM separators used in the current config.
 *
 * @returns              List of repeating BEM entity groups.
 */
const collectRepeatingGroups = (
	root: Root,
	separators: Separators,
): RepeatingGroup[] => {
	const repeatingGroups: RepeatingGroup[] = [];

	root.walk((rule) => {
		if (!isAtRule(rule, ['at-root', 'nest']) && !isRule(rule)) return;

		// Skip rules that cannot split a name. `resolveBemChain` checks each fragment separately.
		const { source } = getRuleContentMeta(rule);
		if (!source.includes('&')) return;

		const chains = resolveBemChain(rule, separators);

		chains.forEach((chain) => {
			// Known interpolations are already substituted by `resolveBemChain`.
			// Keep ignoring only chains whose values could not be resolved statically.
			if (chain.some((item) => item.selector.includes('#{'))) return;

			for (let index = 0; index < chain.length; index++) {
				const current = chain[index];

				// Skip if not the beginning of a new group
				if (
					index > 0
					&& chain[index - 1].type === current.type
				) {
					continue;
				}

				const currentType = current.type;
				const repeating: RepeatingGroupItem[] = [current];
				let i = index + 1;

				// Collect subsequent items of the same type
				while (
					i < chain.length
					&& chain[i].type === currentType
					&& chain[i].selector !== current.selector
				) {
					repeating.push(chain[i]);
					i++;
				}

				if (repeating.length > 1) {
					repeatingGroups.push({
						rule: current.rule,
						repeating,
						ownerSelector: chain[i]?.selector,
						bemSelector: current.selector,
					});
				}
			}
		});
	});

	return repeatingGroups;
};

/**
 * Groups diagnostics by the authored rule so every parent branch shares one move.
 *
 * @param   groups       Repeating groups collected from BEM chains.
 * @param   separators   BEM separators used in the current config.
 *
 * @returns              Distinct diagnostics for each rule in source order.
 */
const getViolationsByRule = (groups: RepeatingGroup[], separators: Separators) => {
	const violations = new Map<Violation['node'], Map<string, Violation>>();
	const nestedSeparators = tsObject.values(separators).map((separator) => `&${separator}`);

	for (const group of groups) {
		const { repeating: [deepestEntity], ownerSelector, bemSelector } = group;
		const { type, part } = deepestEntity;

		if (!part.sourceRange) continue;
		const [index, endIndex] = part.sourceRange;
		const { raw } = getRuleContentMeta(deepestEntity.rule);
		const actual = raw.slice(index, endIndex);

		// While typing, only word separators or the start of a configured BEM separator may be present.
		if (
			/^&[-_]+$/u.test(actual)
			|| nestedSeparators.some((separator) => separator.startsWith(actual))
		) continue;

		// Only the owner becomes `&`. In `&--size_extra { &-large {} }`, both the modifier
		// and its value belong in `&--size_extra-large`. The value alone would lose `--size`.
		const expected = ownerSelector ? `&${bemSelector.slice(ownerSelector.length)}` : bemSelector;

		// Deduplicating by range alone would lose one suggestion for `&__foo, &__bar { &-item {} }`.
		// The same `&-item` needs both `&__foo-item` and `&__bar-item`.
		const key = `${index}-${endIndex}-${type}-${expected}`;
		const reports = violations.get(group.rule) ?? new Map<string, Violation>();
		reports.set(key, { type, expected, node: group.rule, index, endIndex, actual });
		violations.set(group.rule, reports);
	}

	return violations;
};

export default createRule({
	name: 'no-chained-entities',
	meta: {
		category: 'Entity structure',
		categoryOrder: 1,
		isScssOnly: true,
		description: 'Disallows splitting one BEM entity across chained parent selectors in SCSS.',
		deprecated: false,
		fixable: true,
	},
	messages: {
		block: (actual: string, expected: string) => createMessage('block name', actual, expected),
		element: (actual: string, expected: string) => createMessage('element name', actual, expected),
		modifierName: (actual: string, expected: string) => createMessage('modifier name', actual, expected),
		modifierValue: (actual: string, expected: string) => createMessage('modifier value', actual, expected),
	},
	schema,
}, (primary, secondary, { report, messages: ruleMessages, root, result }) => {
	// The rule only applicable to SASS files.
	if (!isSassSyntax(root, result)) return;

	const messages = mergeMessages(ruleMessages, secondary.messages);
	const separators = extractSeparators(secondary.separators);
	const repeatingGroups = collectRepeatingGroups(root, separators);
	const violations = getViolationsByRule(repeatingGroups, separators);
	if (isEmpty(violations)) return;

	const { autofix } = secondary;
	const canFix = autofix?.enabled && result.stylelint.config?.fix
		&& fileExtension(root.source?.input.file ?? result.opts.from ?? '')?.toLowerCase() !== 'sass';
	const disabledRanges = canFix ? tsObject.values(result.stylelint.disabledRanges).flat() : [];

	for (const reports of violations.values()) {
		const fix = canFix
			? getChainedEntityFix([...reports.values()], disabledRanges, autofix.removeEmptyParents)
			: undefined;
		for (const violation of reports.values()) {
			report({
				...violation,
				fix,
				message: messages[violation.type](violation.actual, violation.expected),
				messageArgs: [violation.type, violation.actual, violation.expected],
			});
		}
	}
});
