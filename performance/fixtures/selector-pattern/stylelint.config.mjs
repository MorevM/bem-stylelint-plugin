export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/selector-pattern': [true, {
			separators: { modifierValue: '_' },
			ignoreBlocks: ['legacy-*'],
			patterns: {
				block: ['tile-*', 'card'],
				element: ['title*', 'body*', /^caption$/u, 'KEBAB_CASE_NUMERIC'],
				modifierName: ['act*', 'size'],
				modifierValue: ['wide-*', 'sm'],
			},
			messages: {
				element: (name, fullSelector, patterns) => {
					const allowed = patterns.map(({ source }) => source).join(', ');
					return `Unexpected element ${name} in ${fullSelector}. Allowed patterns are ${allowed}.`;
				},
			},
		}],
	},
};
