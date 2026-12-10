export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/selector-variable-pattern': [true, {
			separators: { modifierValue: '_' },
			resolve: ({ selector, variable, owner }) => {
				if (!selector.element || variable.reference === 'variable' || owner?.block !== selector.block) return;
				if (owner.depth > 1 && owner.element) {
					return ['local', selector.element, selector.modifierName, selector.modifierValue].filter(Boolean).join('-');
				}
				if (selector.modifierValue) return /^state-/u;
				return selector.modifierName ? `${selector.element}-${selector.modifierName}` : selector.element;
			},
			messages: {
				invalidName: (name, expected, context) =>
					`Expected ${expected} for ${context.selector.bemSelector}, found ${name}.`,
			},
		}],
	},
};
