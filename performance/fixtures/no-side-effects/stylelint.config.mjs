export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-side-effects': [true, {
			utilityClasses: ['vendor-*', /^widget-/u],
			separators: { element: '__' },
			ignore: [
				'> span',
				'> \\*',
				'.vendor-*',
				/^\.widget-/u,
				'/^\\.theme-/i',
				'[title="a  b"]',
				'[aria-label="*"]',
			],
			messages: { rejected: (selector) => `Unexpected external selector ${selector}.` },
		}],
	},
};
