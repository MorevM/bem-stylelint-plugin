import { createDefineRules, defineRules } from '../../../create-define-rules/index.ts';
import rule from '../selector-pattern.ts';
import { normalizePattern } from '../utils/index.ts';
import type { ProcessedPattern } from '../selector-pattern.types.ts';

const { ruleName, messages } = rule;
const testCss = createTestRule({ ruleName });
const testScss = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const defineSharedRules = createDefineRules({ utilityClasses: ['is-*', 'hidden', /^js-/u] });
const rules = defineSharedRules({
	'@morev/bem/selector-pattern': [true, {
		patterns: { block: 'PASCAL_CASE', utility: 'KEBAB_CASE' },
		ignoreBlocks: ['is-*'],
	}],
	'@morev/bem/match-file-name': true,
	'@morev/bem/no-side-effects': true,
	'@morev/bem/no-detached-entities': [true, { autofix: { enabled: true } }],
});
const config = rules['@morev/bem/selector-pattern'];
const pascal = normalizePattern('PASCAL_CASE') as ProcessedPattern[];

testCss({
	description: 'Utility classification before BEM parsing',
	config,
	accept: [{
		code: `
			.Card.is-active {}
			.is-active.Card {}
			.Card.hidden {}
			.Card.js-toggle {}
		`,
	}],
	reject: [{
		description: 'Checks the entire utility name even when its prefix matches ignoreBlocks',
		code: `
			.Card.is-Active {}
			.Card.is-active__icon {}
			.Card.other-block {}
			.hidden--mobile {}
		`,
		warnings: [
			{
				message: `Expected utility class \`is-Active\` to match pattern \`KEBAB_CASE\`. (${ruleName})`,
				line: 1, column: 7, endLine: 1, endColumn: 16,
			},
			{
				message: `Expected utility class \`is-active__icon\` to match pattern \`KEBAB_CASE\`. (${ruleName})`,
				line: 2, column: 7, endLine: 2, endColumn: 22,
			},
			{
				message: messages.block('other-block', '.other-block', pascal),
				line: 3, column: 7, endLine: 3, endColumn: 18,
			},
			{
				message: messages.block('hidden', '.hidden--mobile', pascal),
				line: 4, column: 2, endLine: 4, endColumn: 8,
			},
		],
	}],
});

testCss({
	description: 'Utility naming is opt-in',
	config: [true, { utilityClasses: ['is-*'] }],
	accept: [{
		code: `
			.card.is-Active__Icon--Big {}
		`,
	}],
});

testScss({
	description: 'Maps a resolved utility name to the authored interpolation',
	config,
	reject: [{
		code: `
			$state: Active;
			.Card.is-#{$state} {}
		`,
		warnings: [{
			message: `Expected utility class \`is-Active\` to match pattern \`KEBAB_CASE\`. (${ruleName})`,
			line: 2, column: 7, endLine: 2, endColumn: 19,
		}],
	}],
});

testScss({
	description: 'Reports each utility once where the class was authored',
	config: defineRules({
		'@morev/bem/selector-pattern': [true, {
			utilityClasses: ['is-*', /^js-/u],
			patterns: { utility: ['is-open', /^js-[a-z]+$/u] },
			messages: {
				utility: (name, selector, patterns) =>
					`${name} in ${selector} must match ${patterns.map(({ source }) => source).join(' or ')}`,
			},
		}],
	})['@morev/bem/selector-pattern'],
	reject: [{
		code: `
			$state: .js-Toggle;
			.card, .panel {
				&#{$state} {}
				&.is-Closed {}
			}
		`,
		warnings: [
			{
				message: `js-Toggle in .js-Toggle must match is-open or /^js-[a-z]+$/u (${ruleName})`,
				line: 1, column: 10, endLine: 1, endColumn: 19,
			},
			{
				message: `is-Closed in .is-Closed must match is-open or /^js-[a-z]+$/u (${ruleName})`,
				line: 4, column: 4, endLine: 4, endColumn: 13,
			},
		],
	}],
});

testCss({
	description: 'Shares block discovery with file naming and side-effect checks',
	config,
	codeFilename: 'Card.css',
	extraRules: {
		'@morev/bem/match-file-name': rules['@morev/bem/match-file-name'],
		'@morev/bem/no-side-effects': rules['@morev/bem/no-side-effects'],
	},
	accept: [{
		code: `
			.Card__title.is-active {}
			.is-active.Card__body {}
		`,
	}],
});

createTestRule({ ruleName: '@morev/bem/no-detached-entities', customSyntax: 'postcss-scss' })({
	description: 'Keeps utility classes as conditions on the target element',
	config: rules['@morev/bem/no-detached-entities'],
	extraRules: { '@morev/bem/selector-pattern': config },
	accept: [{
		code: `
			.Card {
				&__title {
					&.is-active {}
				}
			}
		`,
	}],
	reject: [{
		code: `
			.Card {
				&__title.is-active {
					color: teal;
				}
			}
		`,
		fixed: `
			.Card {
				&__title {
					&.is-active {
						color: teal;
					}
				}
			}
		`,
		warnings: [{
			message: 'Expected ".is-active" to be nested inside "&__title". (@morev/bem/no-detached-entities)',
			line: 2, column: 10, endLine: 2, endColumn: 20,
		}],
	}],
});
