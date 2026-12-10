export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/match-file-name': [true, {
			separators: { element: '-part-' },
			caseSensitive: true,
			messages: { match: (entity, block) => `Expected ${entity} for ${block}.` },
		}],
	},
};
