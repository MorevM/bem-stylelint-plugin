import plugins from '@morev/bem-stylelint-plugin';

const ruleName = '@morev/bem/no-detached-entities';

export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		[ruleName]: [true, {
			ignore: ['.panel__legacy-*', '.card__legacy-*'],
			utilityClasses: ['is-*', 'has-*'],
			separators: { modifierValue: '_' },
			nesting: {
				element: ['block'],
				blockModifier: ['block'],
				blockModifierValue: [{ parent: 'blockModifier', when: 'shared' }, 'block'],
				elementModifier: [{ parent: 'element', when: 'exists' }, 'block'],
				elementModifierValue: [{ parent: 'elementModifier', when: ['exists', 'shared'] }, 'element'],
			},
			// Exercise the message override with the rule's default owner locations and nesting paths.
			messages: plugins.find((plugin) => plugin.ruleName === ruleName).rule.messages,
		}],
	},
};
