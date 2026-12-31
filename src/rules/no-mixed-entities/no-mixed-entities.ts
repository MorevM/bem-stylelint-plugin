import { quote } from '@morev/utils';
import { parseBemClassName } from '#modules/bem';
import { isSelectorOwnerNode } from '#modules/postcss';
import { createBemOptions, createRule, mergeMessages } from '#modules/rule-utils';
import {
	getRawClassRange,
	getResolvedNodesSourceRange,
	resolveSelectorNodes,
	selectorNodesToString,
	splitSelectorCompounds,
} from '#modules/selectors';
import { schema } from './no-mixed-entities.schema.ts';

export default createRule({
	name: 'no-mixed-entities',
	meta: {
		category: 'Entity structure',
		categoryOrder: 5,
		isScssOnly: false,
		description: 'Disallows different BEM blocks or elements on the same DOM node.',
		deprecated: false,
		fixable: false,
	},
	messages: {
		mixed: (classes: readonly string[]) => {
			const selectors = classes.map((selector) => quote(selector));
			return `Unexpected combination of different BEM entities ${selectors.slice(0, -1).join(', ')} and ${selectors.at(-1)!}.`;
		},
	},
	schema,
}, (primary, secondary, { report, messages: ruleMessages, root }) => {
	const { separators, isUtilityClass } = createBemOptions(secondary);
	const messages = mergeMessages(ruleMessages, secondary.messages);

	root.walk((node) => {
		if (!isSelectorOwnerNode(node)) return;
		const reported = new Set<string>();

		for (const { resolved, replacements } of resolveSelectorNodes({ node }, [])) {
			if (selectorNodesToString(resolved).includes('#{')) continue;

			splitSelectorCompounds(resolved).forEach((compound) => {
				// Only top-level classes participate. Keep their source mappings and authored order.
				const classes = compound
					.filter((part) => part.type === 'class')
					.filter((part) => !isUtilityClass?.(part.value));
				if (classes.length < 2) return;

				const bases = new Map<string, string>();
				const inherited = new Set<string>();
				for (const part of classes) {
					const parsed = parseBemClassName(part.value, separators);
					if (!parsed?.block) continue;
					const base = JSON.stringify([parsed.block.value, parsed.element?.value]);
					const raw = part.toString().trim();
					if (!bases.has(base)) bases.set(base, raw);

					// A modifier suffix changes the class but keeps the inherited base.
					// An element suffix extends the base beyond the range supplied by &.
					const end = (parsed.element ?? parsed.block).indices[1];
					const rawEnd = raw.includes('\\') ? getRawClassRange(raw.slice(1), 0, end)[1] : end;
					if (replacements.some(({ type, resolvedRange: [start, stop] }) => {
						return type !== 'interpolation' && part.sourceIndex >= start && part.sourceIndex + 1 + rawEnd <= stop;
					})) inherited.add(base);
				}

				if (bases.size < 2 || bases.size === inherited.size) return;
				const range = getResolvedNodesSourceRange(classes);
				if (!range) return;
				const key = `${range.index}:${range.endIndex}`;
				if (reported.has(key)) return;
				reported.add(key);

				const selectors = [...bases.values()];
				report({
					node,
					...range,
					message: messages.mixed(selectors),
					messageArgs: ['mixed', selectors],
				});
			});
		}
	});
});
