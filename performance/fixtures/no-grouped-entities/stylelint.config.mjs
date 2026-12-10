export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/no-grouped-entities': [true, {
			separators: { element: '__' },
			strict: false,
		}],
	},
};
