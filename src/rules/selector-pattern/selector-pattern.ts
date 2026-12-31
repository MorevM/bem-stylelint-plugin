import { isUndefined, toArray } from '@morev/utils';
import { BEM_ENTITIES, parseBemClassName } from '#modules/bem';
import { getRuleContentMeta } from '#modules/postcss';
import { createBemOptions, createRule, isSassSyntax, mergeMessages } from '#modules/rule-utils';
import { getPartSourceRange, getRawClassRange, parseSelectors, resolveNestedSelector } from '#modules/selectors';
import { toRegExp } from '#modules/shared';
import { schema } from './selector-pattern.schema.ts';
import {
	createMessage,
	createViolationsRegistry,
	getLiteralRange,
	getSelectorDeclarations,
	normalizePattern,
} from './utils/index.ts';
import type { AtRule, Declaration, Root, Rule } from 'postcss';
import type { ClassName } from 'postcss-selector-parser';
import type { ProcessedPattern } from './selector-pattern.types.ts';

export default createRule({
	name: 'selector-pattern',
	meta: {
		category: 'Naming',
		categoryOrder: 1,
		isScssOnly: false,
		description: 'Enforces naming patterns for BEM entities and utility classes.',
		deprecated: false,
		fixable: false,
	},
	messages: {
		utility: (name: string, fullSelector: string, patterns: ProcessedPattern[]) =>
			createMessage('utility', name, fullSelector, patterns),
		block: (entityValue: string, fullSelector: string, patterns: ProcessedPattern[]) =>
			createMessage('block', entityValue, fullSelector, patterns),
		element: (entityValue: string, fullSelector: string, patterns: ProcessedPattern[]) =>
			createMessage('element', entityValue, fullSelector, patterns),
		modifierName: (name: string, fullSelector: string, patterns: ProcessedPattern[]) =>
			createMessage('modifier name', name, fullSelector, patterns),
		modifierValue: (entityValue: string, fullSelector: string, patterns: ProcessedPattern[] | false) => {
			if (patterns === false) {
				return 'Modifier values are not allowed according to the configuration';
			}

			return createMessage('modifier value', entityValue, fullSelector, patterns);
		},
	},
	schema,
}, (primary, secondary, { report, messages: ruleMessages, root, result }) => {
	// Normalize all configured patterns to internal RegExp format,
	// resolve string wildcards and keywords like 'KEBAB_CASE'.
	const utilityPatterns = isUndefined(secondary.patterns.utility)
		? undefined
		: normalizePattern(secondary.patterns.utility);
	const patterns = {
		block: normalizePattern(secondary.patterns.block),
		element: normalizePattern(secondary.patterns.element),
		modifierName: normalizePattern(secondary.patterns.modifierName),
		modifierValue: normalizePattern(secondary.patterns.modifierValue),
	};

	const bemOptions = createBemOptions(secondary);
	const messages = mergeMessages(ruleMessages, secondary.messages);

	// Precompile ignore list for block names
	const ignoredBlocks = toArray(secondary.ignoreBlocks)
		.map((entry) => toRegExp(entry, { allowWildcard: true }));

	const { violations, hasParentViolation } = createViolationsRegistry();
	const utilityRanges = new WeakMap<Rule | AtRule | Declaration, Set<number>>();

	const checkClass = (
		node: Rule | AtRule | Declaration,
		classNode: ClassName,
		getRange: (start: number, end: number) => [number, number] | undefined,
	) => {
		if (classNode.value.includes('#{')) return;
		const selector = `.${classNode.value}`;
		const nameStart = classNode.sourceIndex + 1;
		const rawName = classNode.toString().trimStart().slice(1);
		if (bemOptions.isUtilityClass?.(classNode.value)) {
			if (!utilityPatterns || utilityPatterns.some(({ regexp }) => classNode.value.search(regexp) !== -1)) return;
			const end = rawName.includes('\\')
				? getRawClassRange(rawName, 0, classNode.value.length)[1]
				: classNode.value.length;
			const range = getRange(nameStart, nameStart + end);
			if (!range) return;

			// A single authored class can appear in the expansion of every parent selector.
			const reported = utilityRanges.get(node) ?? new Set<number>();
			if (reported.has(range[0])) return;
			reported.add(range[0]);
			utilityRanges.set(node, reported);

			report({
				node,
				index: range[0],
				endIndex: range[1],
				message: messages.utility(classNode.value, selector, utilityPatterns),
				messageArgs: ['utility', classNode.value, selector, utilityPatterns],
			});
			return;
		}

		const parts = parseBemClassName(classNode.value, bemOptions.separators);
		const block = parts?.block;
		if (!parts || !block || ignoredBlocks.some((pattern) => block.value.search(pattern) !== -1)) return;

		for (const type of BEM_ENTITIES) {
			const part = parts[type];
			if (!part) continue;
			const entityPatterns = patterns[type];
			if (entityPatterns && entityPatterns.some((pattern) => part.value.search(pattern.regexp) !== -1)) continue;

			const [start, end] = rawName.includes('\\')
				? getRawClassRange(rawName, ...part.indices)
				: part.indices;
			const range = getRange(nameStart + start, nameStart + end);
			if (!range) continue;
			if (node.type !== 'decl') {
				if (hasParentViolation(node, selector, type, part.value)) continue;
				violations.push({ node, type, selector, value: part.value });
			}

			report({
				node,
				index: range[0],
				endIndex: range[1],
				// Only the modifier-value message can receive `false` instead of patterns.
				message: messages[type](part.value, selector, entityPatterns as ProcessedPattern[]),
				messageArgs: [type, part.value, selector, entityPatterns],
			});
		}
	};

	const checkDeclarations = (owner: Root | Rule | AtRule) => {
		for (const { declaration, classNode, literals, offset } of getSelectorDeclarations(owner)) {
			checkClass(declaration, classNode, (start, end) => getLiteralRange(start, end, literals, offset));
		}
	};

	const isSass = isSassSyntax(root, result);
	if (isSass) checkDeclarations(root);
	root.walk((rule) => {
		if (rule.type !== 'rule' && rule.type !== 'atrule') return;
		if (isSass) checkDeclarations(rule);
		if (rule.type === 'atrule' && rule.name !== 'at-root') return;
		const headerOffset = getRuleContentMeta(rule).offset;
		for (const { resolved, replacements, offset } of resolveNestedSelector({ node: rule })) {
			const visitClass = (node: ClassName) => {
				checkClass(rule, node, (start, end) => getPartSourceRange(start, end, replacements, headerOffset + offset));
			};
			for (const nodes of parseSelectors(resolved)) {
				for (const node of nodes) {
					if (node.type === 'class') visitClass(node);
					if (node.type === 'pseudo') node.walkClasses(visitClass);
				}
			}
		}
	});
});
