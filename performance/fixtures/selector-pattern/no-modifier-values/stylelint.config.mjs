export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/selector-pattern': [true, {
			separators: { modifierValue: '_' },
			ignoreBlocks: ['legacy-*'], patterns: { modifierValue: false },
		}],
	},
};
