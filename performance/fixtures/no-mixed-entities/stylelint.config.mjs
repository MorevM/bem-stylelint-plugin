export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-mixed-entities': [true, {
			separators: { element: '__', modifier: '--', modifierValue: '_' },
			utilityClasses: ['clearfix', 'is-*', /^js-/u],
			messages: { mixed: (classes) => `Mixed BEM entities ${classes.join(', ')}.` },
		}],
	},
};
