export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-grouped-entities': [true, {
			utilityClasses: ['muted', 'is-*'],
			separators: { element: '__' },
			strict: false,
			autofix: { enabled: true },
		}],
	},
};
