export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/no-chained-entities': [true, {
			autofix: { enabled: true, removeEmptyParents: true },
			separators: { element: '__' },
			messages: { element: (name, expected) => `Write ${name} as ${expected}.` },
		}],
	},
};
