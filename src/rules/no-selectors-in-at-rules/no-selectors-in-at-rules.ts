import { toArray, tsObject } from '@morev/utils';
import { isRule } from '#modules/postcss';
import { createRule, mergeMessages } from '#modules/rule-utils';
import { isSassControlRule, isSassDefinition } from '#modules/sass';
import { createPatternMatcher, normalizeParameterWhitespace, toRegExp } from '#modules/shared';
import { schema } from './no-selectors-in-at-rules.schema.ts';

export default createRule({
	name: 'no-selectors-in-at-rules',
	meta: {
		category: 'General CSS / SCSS',
		categoryOrder: 3,
		isScssOnly: false,
		description: 'Disallows placing rules (selectors) inside at-rules.',
		deprecated: false,
		fixable: false,
	},
	messages: {
		unexpected: (ruleName: string, atRuleName: string) =>
			`Unexpected rule "${ruleName}" inside at-rule "${atRuleName}".`,
	},
	schema,
}, (primary, secondary, { report, messages: ruleMessages, root }) => {
	const messages = mergeMessages(ruleMessages, secondary.messages);

	const normalizedIgnore = tsObject.entries(secondary.ignore)
		.map(([key, value]) => ({
			nameRegex: toRegExp(key, { allowWildcard: true }),
			patterns: toArray(value),
		}));

	const matchersByName = new Map<string, (params: string) => boolean>();
	const shouldIgnore = (name: string, params: string) => {
		let matches = matchersByName.get(name);
		if (!matches) {
			const patterns = normalizedIgnore.filter(({ nameRegex }) => name.search(nameRegex) !== -1)
				.flatMap((entry) => entry.patterns);
			matches = createPatternMatcher(patterns, (value) => normalizeParameterWhitespace(value, name));
			matchersByName.set(name, matches);
		}
		return matches(params);
	};

	root.walkAtRules((atRule) => {
		if (!atRule.nodes?.length) return;
		if (isSassControlRule(atRule) || isSassDefinition(atRule)) return;
		if (atRule.name === 'keyframes') return;
		if (normalizedIgnore.length && shouldIgnore(atRule.name, atRule.params)) return;

		atRule.nodes.forEach((node) => {
			if (!isRule(node)) return;

			report({
				message: messages.unexpected(node.selector, atRule.name),
				messageArgs: ['unexpected', node.selector, atRule.name],
				node,
				word: node.selector,
			});
		});
	});
});
