export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-grouped-entities': [true, {
			strict: true,
			autofix: { enabled: true },
			allowGroups: [
				['&:hover', ['&--current', '&--active']],
				{ includes: ['&:focus-visible', '&--expanded'], maxSize: 3 },
				['&__previous', '&__next'],
			],
		}],
	},
};
