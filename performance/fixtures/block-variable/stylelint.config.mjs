export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/block-variable': [true, {
			utilityClasses: ['is-*', /^js-/u],
			separators: { modifier: '_' },
			name: 'b',
			interpolation: 'always',
			firstChild: true,
			replaceBlockName: true,
		}],
	},
};
