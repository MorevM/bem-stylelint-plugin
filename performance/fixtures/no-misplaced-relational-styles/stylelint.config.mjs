export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-misplaced-relational-styles': [true, {
			utilityClasses: ['is-*', /^js-/u],
			separators: { element: '__' },
			messages: {
				misplaced: (target, owner, targetLine) => {
					const source = owner ? ` from ${owner}` : '';
					const destination = targetLine ? `${target} on line ${targetLine}` : target;
					return `Move these styles${source} to ${destination}.`;
				},
			},
		}],
	},
};
