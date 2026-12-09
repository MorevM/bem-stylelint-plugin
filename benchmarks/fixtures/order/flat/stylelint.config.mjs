const blockSpacing = {
	before: {
		rules: [
			{ when: 'first-nested', mode: 'never' },
		],
		default: 'always',
	},
	between: 'always',
};

export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	rules: {
		'@morev/bem/order': [true, {
			grouping: false,
			root: {
				order: [
					{
						type: 'rule',
						selectorSet: {
							minSize: 2,
							maxSize: 3,
						},
						blankLines: blockSpacing,
					},
					{ type: 'rule', blankLines: blockSpacing },
					{
						type: 'at-rule',
						name: 'media',
						parameter: /^print\b/u,
						hasBlock: true,
						blankLines: blockSpacing,
					},
				],
				unspecified: { position: 'bottom', blankLines: blockSpacing },
			},
			order: [
				'custom-properties',
				'group:layout',
				'declarations',
				'css:media',
				'css:container',
				{
					type: 'rule',
					selectorSet: { includes: [':hover'], minSize: 2 },
					blankLines: blockSpacing,
				},
				{ type: 'rule', relativeSelector: /^&:/u, blankLines: blockSpacing },
				{ type: 'rule', blankLines: blockSpacing },
			],
			unspecified: {
				position: 'bottom',
				label: 'remaining items',
				blankLines: blockSpacing,
			},
			groups: {
				layout: {
					properties: ['display', /^gap$/u, 'padding'],
					blankLines: {
						between: 'never',
						after: {
							rules: [
								{
									when: {
										all: [
											{ minItems: 3, scope: 'container' },
											{ not: 'last-nested' },
										],
									},
									mode: 'always',
								},
							],
							default: 'never',
						},
					},
				},
			},
			categories: {
				'custom-properties': {
					sort: { by: 'name' },
					blankLines: {
						between: 'never',
						after: {
							rules: [
								{ when: 'last-nested', mode: 'never' },
							],
							default: 'always',
						},
					},
				},
				'declarations': {
					order: ['color', '*'],
					sort: { by: 'name' },
					blankLines: { between: 'never' },
				},
				'css:media': {
					sort: {
						by: 'dimension',
						units: ['px', 'em', '*'],
						unresolved: 'bottom',
					},
					blankLines: blockSpacing,
				},
				'css:container': { blankLines: blockSpacing },
			},
			selectorList: {
				order: 'inherit',
				sort: { by: 'name' },
			},
		}],
	},
};
