export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-selectors-in-at-rules': [true, {
			ignore: { 'supports': ['selector(\\*)', '(display: grid)'], 'custom-*': ['theme-*'] },
			messages: { unexpected: (selector, atRule) => `Move ${selector} outside @${atRule}.` },
		}],
	},
};
