export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/order': [true, {
			grouping: false,
			root: {
				order: [
					// Matching hover with visible focus requires reserving hover for the second group.
					{ type: 'rule', selectorSet: { equals: [[':hover', ':focus-visible'], [':hover', ':focus']] } },
					{ type: 'rule', selectorSet: { equals: [':hover', ':focus'] } },
					'rules',
				],
			},
			categories: {
				'pseudo-classes': [
					{ selectorSet: { includes: [':hover', [':focus-visible', ':focus']], maxSize: 2 } },
					'*',
				],
			},
		}],
	},
};
