const ruleSpacing = {
	blankLines: {
		before: {
			rules: [
				{
					when: { not: 'first-nested' },
					mode: 'always',
				},
			],
		},
		between: 'always',
	},
};

export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [
		{
			files: ['**/*.scss'],
			customSyntax: 'postcss-scss',
		},
	],
	rules: {
		'@morev/bem/order': [true, {
			grouping: 'bem',
			utilityClasses: ['is-current', 'is-*'],
			separators: {
				modifierValue: '_',
			},
			root: {
				order: [
					'sass:mixins',
					'rules',
					{
						type: 'at-rule',
						name: 'media',
						parameter: /^print\b/u,
						blankLines: {
							before: 'always',
							after: 'always',
						},
					},
					'css:media',
				],
			},
			order: [
				'sass:variables',
				'custom-properties',
				'group:layout',
				'sass:include-statements',
				'declarations',
				'base',
				'css:media',
				'qualifiers:type',
				'pseudo-classes',
				'bem:modifiers',
				'qualifiers:class',
				'qualifiers:attribute',
				'qualifiers',
				'bem:context:internal',
				'bem:context:external',
				'bem:elements',
				'rules',
			],
			groups: {
				layout: {
					properties: ['display', 'gap', 'padding'],
					blankLines: {
						between: 'never',
						after: {
							rules: [
								{
									when: 'last-nested',
									mode: 'never',
								},
							],
							default: 'always',
						},
					},
				},
			},
			categories: {
				'custom-properties': {
					blankLines: {
						between: 'never',
						after: {
							rules: [
								{
									when: { minItems: 2 },
									mode: 'always',
								},
							],
							default: 'never',
						},
					},
				},
				'base': ruleSpacing,
				'css:media': {
					...ruleSpacing,
					sort: {
						by: 'dimension',
						units: ['px', '*', 'em'],
					},
				},
				'pseudo-classes': ruleSpacing,
				'bem:modifiers': ruleSpacing,
				'qualifiers': ruleSpacing,
				'bem:context:internal': ruleSpacing,
				'bem:context:external': ruleSpacing,
				'bem:elements': {
					...ruleSpacing,
					sort: {
						by: 'name',
					},
				},
				'rules': ruleSpacing,
			},
			selectorList: {
				order: [':focus-visible', ':hover'],
				unspecified: 'bottom',
				sort: {
					by: 'name',
				},
			},
		}],
	},
};
