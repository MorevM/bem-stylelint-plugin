const breakpoints = [
	'phone-small', 'phone-medium', 'phone-large',
	'tablet-small', 'tablet-medium', 'tablet-large',
	'laptop-small', 'laptop-medium', 'laptop-large',
	'desktop', 'desktop-2k', 'desktop-4k',
];

const mediaOrder = [
	...breakpoints.flatMap((name) => [`(--less-${name})`, `(--${name})`]),
	'*',
];

export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [
		{ files: ['**/*.scss'], customSyntax: 'postcss-scss' },
	],
	rules: {
		'@morev/bem/block-variable': [true, {
			name: 'b',
			interpolation: 'always',
			firstChild: true,
			replaceBlockName: true,
		}],
		'@morev/bem/match-file-name': [true, {
			caseSensitive: true,
			matchDirectory: false,
		}],
		'@morev/bem/no-block-properties': [true, {
			presets: ['EXTERNAL_GEOMETRY', 'CONTEXT_DEPENDENT', 'POSITIONING'],
			ignoreBlocks: ['the-*', 'app-*', 'layout-*'],
		}],
		'@morev/bem/no-chained-entities': true,
		'@morev/bem/no-detached-entities': true,
		'@morev/bem/no-grouped-entities': [true, { strict: false }],
		'@morev/bem/no-misplaced-relational-styles': true,
		'@morev/bem/no-selectors-in-at-rules': true,
		'@morev/bem/no-side-effects': true,
		'@morev/bem/no-unused-variables': [true, { ignore: ['b'] }],
		'@morev/bem/order': [true, {
			root: {
				order: [
					[
						'sass:variables',
						'sass:functions',
						'sass:mixins',
						'css:functions',
						'css:mixins',
						'sass:placeholders',
						'sass:includes',
						'sass:diagnostics',
					],
					'custom-properties',
					'rules',
					'css:media',
					'css:container',
					'at-rules',
				],
			},
			order: [
				'sass:functions',
				'sass:variables',
				'custom-properties',
				{ type: 'at-rule', name: 'extend' },
				'sass:include-statements',
				'declarations',
				'base',

				'group:contextual-states',
				'sass:include-blocks',
				'css:media',
				'css:container',
				'at-rules',

				'pseudo-classes',
				'pseudo-classes:pseudo-element',
				'qualifiers:type',
				'qualifiers:class',
				'qualifiers:attribute',
				'qualifiers',
				'bem:modifiers',
				'pseudo-elements',

				'bem:context:internal',
				'bem:context:external',
				'bem:elements',
				'rules',
			],
			categories: {
				'css:media': mediaOrder,
				'pseudo-classes': [
					':link',
					':visited',
					':hover',
					':focus-within',
					':focus',
					':focus-visible',
					':active',
					'*',
					[':has', ':is', ':not', ':where'],
				],
				'bem:elements': { sort: { by: 'name' } },
			},
			groups: {
				'contextual-states': [
					':empty',
					':only-child',
					':only-of-type',
					':first-child',
					':last-child',
					':first-of-type',
					':last-of-type',
					':nth-child',
					':nth-last-child',
					':nth-of-type',
					':nth-last-of-type',
				].map((pseudoClass) => ({
					type: 'rule',
					relativeSelector: new RegExp(`^&${pseudoClass}(?=[,(]|$)`, 'u'),
				})),
			},
		}],
		'@morev/bem/selector-pattern': [true, {
			patterns: {
				block: 'KEBAB_CASE',
				element: 'KEBAB_CASE_NUMERIC',
				modifierName: 'KEBAB_CASE',
				modifierValue: 'KEBAB_CASE_NUMERIC',
			},
		}],
		'@morev/bem/selector-variable-pattern': [true, {
			resolve: ({ owner, selector, variable }) => {
				if (!owner || selector.block !== owner.block) return;
				if (owner.depth > 1 && variable.reference === 'self') return 'self';
				if (owner.depth === 1 && selector.modifierName) {
					return [selector.element ?? 'b', selector.modifierName, selector.modifierValue]
						.filter(Boolean).join('--');
				}
				return selector.element;
			},
		}],
	},
};
