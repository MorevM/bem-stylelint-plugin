export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/block-variable': [true, {
			separators: { modifier: '_is-' },
			name: 'b',
			interpolation: 'always',
			firstChild: true,
			replaceBlockName: true,
		}],
	},
};
