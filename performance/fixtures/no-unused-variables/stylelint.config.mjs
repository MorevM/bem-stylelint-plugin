export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/no-unused-variables': [true, {
			checkRoot: true, ignore: ['theme-*', /^space-\d+$/u],
			messages: { unused: (variable) => `Unused Sass variable ${variable}.` },
		}],
	},
};
