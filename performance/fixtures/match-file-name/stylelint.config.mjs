export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/match-file-name': [true, {
			separators: { element: '__' },
			caseSensitive: true,
			messages: { match: (entity, blockName) => `Start the ${entity} name with "${blockName}".` },
		}],
	},
};
