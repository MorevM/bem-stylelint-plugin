import { createDefineRules, defineRules } from '../../../create-define-rules/index.ts';
import rule from '../no-mixed-entities.ts';

const { ruleName } = rule;
const testConfig = createTestRuleConfig({ ruleName });
const testRule = createTestRule({ ruleName });
const options = {
	separators: { element: '__', modifier: '_', modifierValue: '_' },
	utilityClasses: ['clearfix', 'is-*', /^js-/u],
};

testConfig({
	description: 'Rule settings',
	accept: [{ config: null }, { config: true }, { config: [true, options] }],
	reject: [
		{ config: false },
		{ config: [true, { utilityClasses: [42] }] },
		{ config: [true, { separators: { element: 1 } }] },
		{ config: [true, { messages: { mixed: 'invalid' } }] },
	],
});

const local = defineRules({
	'@morev/bem/no-mixed-entities': [true, {
		...options,
		messages: {
			mixed: (classes) => {
				expectTypeOf(classes).toEqualTypeOf<readonly string[]>();

				return `Separate ${classes.join(' and ')}.`;
			},
		},
	}],
});

testRule({
	description: 'Local separators, utility patterns and message callback',
	config: local['@morev/bem/no-mixed-entities'],
	accept: [{
		code: `
			.card.card_wide.card_theme_dark.clearfix.is-open.js-menu {}
			.card__title.card__title_large {}
		`,
	}],
	reject: [{
		code: `
			.clearfix.card_wide.is-open.modal__body_large.js-menu {}
		`,
		warnings: [{
			message: `Separate .card_wide and .modal__body_large. (${ruleName})`,
			line: 1, column: 10, endLine: 1, endColumn: 46,
		}],
	}],
});

const shared = createDefineRules(options)({
	'@morev/bem/no-mixed-entities': true,
	'@morev/bem/no-detached-entities': true,
});

testRule({
	description: 'Both rules use the shared naming convention',
	config: shared['@morev/bem/no-mixed-entities'],
	extraRules: { '@morev/bem/no-detached-entities': shared['@morev/bem/no-detached-entities'] },
	accept: [{
		code: `
			.card_wide.card_theme_dark {}
			.card {
				&.is-open.js-toggle.clearfix {}
			}
		`,
	}],
	reject: [{
		code: `
			.card {
				&.is-open.modal__body_large {}
			}
		`,
		warnings: [{
			message: rule.messages.mixed(['.card', '.modal__body_large']),
			line: 2, column: 2, endLine: 2, endColumn: 29,
		}],
	}],
});
