export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/selector-variable-pattern': [true, {
			utilityClasses: ['is-*', /^js-/u],
			resolve: ({ selector }) => selector.element ?? selector.block,
		}],
	},
};
