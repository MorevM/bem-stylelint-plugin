import rule from '../no-detached-entities.ts';
import type { Owner, SecondaryOption } from '../no-detached-entities.types.ts';

const { ruleName, messages } = rule;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const testCssRule = createTestRule({ ruleName });
const ungroupedValuesNesting = {
	blockModifierValue: ['block', 'blockModifier'],
	elementModifierValue: ['element', 'elementModifier'],
} satisfies SecondaryOption['nesting'];

testRule({
	description: 'SCSS nesting suggestions',
	config: true,
	reject: [
		{
			description: 'Names only the condition and its missing parent',
			code: `
				.base-image {
					&--preloader:not(.is-loaded) {}
				}
			`,
			warnings: [{
				message: `Expected ":not(.is-loaded)" to be nested inside "&--preloader". (${ruleName})`,
				line: 2, column: 14, endLine: 2, endColumn: 30,
			}],
		},
		{
			description: 'Highlights the entire condition when several qualifiers must move together',
			code: `
				.card {
					&__title[hidden]:not(.is-loading)::before {}
				}
			`,
			warnings: [{
				message: `Expected "[hidden]:not(.is-loading)::before" to be nested inside "&__title". (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 43,
			}],
		},
		{
			description: 'Points to the existing modifier',
			code: `
				.base-image {
					&--preloader {}
					&--preloader:not(.is-loaded) {}
				}
			`,
			warnings: [{
				message: `Expected ":not(.is-loaded)" to be nested inside "&--preloader" (line 2). (${ruleName})`,
				line: 3, column: 14, endLine: 3, endColumn: 30,
			}],
		},
		{
			description: 'Starts the path inside the enclosing block',
			code: `
				.card {
					&__title--active:hover {}
				}
			`,
			warnings: [{
				message: `Expected nesting: "&__title" → "&--active" → "&:hover". (${ruleName})`,
				line: 2, column: 2, endLine: 2, endColumn: 24,
			}],
		},
		{
			description: 'Includes the block when the entire path is missing',
			code: `
				.card__title--active:hover {}
			`,
			warnings: [{
				message: `Expected nesting: ".card" → "&__title" → "&--active" → "&:hover". (${ruleName})`,
				line: 1, column: 1, endLine: 1, endColumn: 27,
			}],
		},
		{
			description: 'Keeps a sibling element name intact when it shares a prefix',
			code: `
				.card {
					&__title-text {}
					&__title {
						&-text:hover {}
					}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside ".card__title-text" (line 2). (${ruleName})`,
				line: 4, column: 9, endLine: 4, endColumn: 15,
			}],
		},
	],
});

testRule({
	description: 'Custom nesting messages',
	config: [true, {
		messages: {
			detached: (selector, owners, path) => {
				const chain = path.map((owner) => `${owner.selector}@${owner.line ?? '?'}`);
				return `${selector} inside ${owners[0].selector} via ${chain.join(' > ')}`;
			},
		},
	} satisfies SecondaryOption],
	reject: [{
		description: 'Preserves resolved selectors and the enclosing block in the callback path',
		code: `
			.card {
				&__title:hover {}
			}
		`,
		warnings: [{
			message: `.card__title:hover inside .card__title via .card@1 > .card__title@? (${ruleName})`,
			line: 2, column: 10, endLine: 2, endColumn: 16,
		}],
	}],
});

const formatOwner = ({ selector, line }: Owner) => line ? `«${selector}» (строка ${line})` : `«${selector}»`;

testRule({
	description: 'Localized nesting suggestions',
	config: [true, {
		messages: {
			detached: (_selector, _owners, _path, suggestion) => {
				if (suggestion.steps.length) {
					const steps = suggestion.steps.map((step) => formatOwner(step));
					return `Ожидаемая вложенность: ${steps.join(' → ')}.`;
				}

				const parents = suggestion.parents.map((parent) => formatOwner(parent)).join(' или ');
				return `Вложите «${suggestion.target}» в ${parents}.`;
			},
		},
	} satisfies SecondaryOption],
	reject: [
		{
			description: 'Names the missing parent inside the current block',
			code: `
				.card {
					&__title:hover {}
				}
			`,
			warnings: [{
				message: `Вложите «:hover» в «&__title». (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 16,
			}],
		},
		{
			description: 'Includes the declared block and its line outside the block',
			code: `
				.card {}
				.card__title:hover {}
			`,
			warnings: [{
				message: `Ожидаемая вложенность: «.card» (строка 1) → «&__title» → «&:hover». (${ruleName})`,
				line: 2, column: 1, endLine: 2, endColumn: 19,
			}],
		},
		{
			description: 'Identifies the failing branch in a parent list',
			code: `
				.card, .button {
					&__title:hover {}
				}
			`,
			warnings: [{
				message: `Вложите «:hover» в «.card__title». (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 16,
			}],
		},
	],
});

testRule({
	description: 'Immediate parent and nesting path in one message',
	config: [true, {
		nesting: ungroupedValuesNesting,
		messages: {
			detached: (_selector, owners, _path, { target, parents, steps }) => {
				const destinations = parents.map((parent) => parent.selector).join(' or ');
				const chain = steps.map((step) => step.selector).join(' → ');
				return `Move ${target} inside ${destinations} (one of ${owners.length} allowed parents). ${chain}.`;
			},
		},
	} satisfies SecondaryOption],
	reject: [{
		description: 'Names the parent selected by the shortest path and preserves both allowed owners',
		code: `
			.card {}
			.card__title--theme_dark {}
		`,
		warnings: [{
			message: 'Move &--theme_dark inside &__title (one of 2 allowed parents). '
				+ `.card → &__title → &--theme_dark. (${ruleName})`,
			line: 2, column: 1, endLine: 2, endColumn: 25,
		}],
	}],
});

testRule({
	description: 'SCSS entity ownership with default options',
	config: true,
	accept: [
		{
			description: 'Treats bare nesting selectors as references to the existing element',
			code: `
				.card {
					&__table {
						& { display: block; }
						&,
						td { color: red; }
					}
				}
			`,
		},
		{
			description: 'Keeps modifiers inside their base entities and allows lone values without modifier-name groups',
			code: `
				.block {
					&--active {}
					&--size_large {}
					&--theme {
						&_dark {}
						&_light {}
					}
					&__title {
						&:hover,
						&::before,
						&:is(:hover, :focus),
						&:has(.icon, .badge),
						&:not(.disabled, .loading),
						&[aria-current='true'],
						&.is-active {}
						&.block__title--active {}
						&.block__title--size_large {}
						&--theme {
							&_dark {
								&:hover {}
							}
							&_light {}
						}
					}
				}
			`,
		},
		{
			description: 'Compares owner BEM identity independently of its local state',
			code: `
				.block {
					&:is(:hover, :focus) {
						@at-root .block__title {}
					}
				}
			`,
		},
		{
			description: 'Keeps conditional wrappers transparent to lexical ownership',
			code: `
				.block {
					@media (width <= 85px) {
						@supports (display: grid) {
							@nest &__title {}
						}
					}
				}
			`,
		},
		{
			description: 'Keeps lone modifier values independent across root and separate media regions',
			code: `
				.card {
					&--theme_system {}
				}

				@media (width <= 85px) {
					.card {
						&--theme_dark {}
					}
				}

				@media (width > 85px) {
					.card {
						&--theme_light {}
					}
				}

				@media (width <= 85px) {
					.card {
						&--theme_contrast {}
					}
				}
			`,
		},
		{
			description: 'Does not impose a conditional modifier group on outer or sibling declarations',
			code: `
				.card {
					&--theme_dark {}
				}

				@media (width <= 85px) {
					.card {
						&--theme {}
					}
				}

				@media (width > 85px) {
					.card {
						&--theme_light {}
					}
				}
			`,
		},
		{
			description: 'Separates selector contexts including different combinators',
			code: `
				.dark .card {
					&--theme {}
				}

				.light .card {
					&--theme_light {}
				}

				.dark > .card {
					&--theme_contrast {}
				}

				.card {
					&--theme_system {}
				}
			`,
		},
		{
			description: 'Keeps hoisted values separate from the conditions removed by static at-root queries',
			code: `
				.card {
					@media (width <= 85px) {
						&--theme_dark {}
						@at-root (without: media) {
							&--theme_light {}
						}
						@supports (display: grid) {
							&--size_small {}
							@at-root (with: supports) {
								.card {
									&--size_large {}
								}
							}
						}
					}
				}
			`,
		},
		{
			description: 'Skips indeterminate targets or owners',
			code: `
				#{$unknown}__title {}

				#{$unknown} {
					@at-root .block__target:hover {}
				}

				.block__title.block__label {}

				:is(.block__title, .block__label) {
					@at-root .block__target:hover {}
				}

				:where(.block) {
					@at-root .block__target:hover {}
				}

				.block__title.block__label {
					@at-root .block__target:hover {}
				}
			`,
		},
		{
			description: 'Distinguishes local nesting from authored relations under inherited context',
			code: `
				.layout .block {
					&__title {
						&:has(> .icon, .badge) {}
					}
					.block__title:hover {}
					.theme &__label:hover {}
					$relation: '.theme .wrapper';
					#{$relation}&__icon:hover {}
				}
			`,
		},
	],
	reject: [
		{
			description: 'Still reports a detached element after a bare nesting selector',
			code: `
				.card {
					&__table {
						& { display: block; }
					}
				}

				.card__orphan {}
			`,
			warnings: [
				{ line: 7, message: messages.detached('.card__orphan', [{ selector: '.card', line: 1 }], []) },
			],
		},
		{
			description: 'References the block in the same media region when several declarations exist',
			code: `
				.the-component {}

				.the-component__title--large {}

				@media (width <= 85px) {
					.the-component {}
					.the-component__abc {}
				}
			`,
			warnings: [
				{ line: 3, message: messages.detached('.the-component__title--large', [
					{ selector: '.the-component__title' },
				], [{ selector: '.the-component', line: 1 }, { selector: '.the-component__title' }]) },
				{ line: 7, message: messages.detached('.the-component__abc', [{ selector: '.the-component', line: 6 }], []) },
			],
		},
		{
			description: 'Prefers lexical ancestors and otherwise the nearest declaration in the same context',
			code: `
				.card {}

				.card {
					@at-root .card {}
					&__title:hover {}
				}

				.card {}

				.card__label:hover {}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
					line: 5, column: 10, endLine: 5, endColumn: 16,
				},
				{
					message: `Expected nesting: ".card" (line 8) → "&__label" → "&:hover". (${ruleName})`,
					line: 10, column: 1, endLine: 10, endColumn: 19,
				},
			],
		},
		{
			description: 'Uses outer selector contexts for exists and groups values only inside their media region',
			code: `
				.theme .card--size {}

				@media (width <= 85px) {
					.theme .layout .card {
						&--size_large {}
						&--theme_dark {}
						&--theme_light {}
					}
				}
			`,
			warnings: [
				{
					message: `Expected "&_large" to be nested inside "&--size" (line 1). (${ruleName})`,
					line: 5, column: 3, endLine: 5, endColumn: 16,
				},
				{
					message: `Expected "&_dark" to be nested inside "&--theme". (${ruleName})`,
					line: 6, column: 3, endLine: 6, endColumn: 16,
				},
				{
					message: `Expected "&_light" to be nested inside "&--theme". (${ruleName})`,
					line: 7, column: 3, endLine: 7, endColumn: 17,
				},
			],
		},
		{
			description: 'Reports local extensions under inherited context once across parent-list expansions',
			code: `
				.layout .block, .theme .block {
					&__title:hover {}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 16,
			}],
		},
		{
			description: 'Counts existing and shared modifier groups under inherited context',
			code: `
				.layout .block {
					&--size_large {}
					&--size {}
					&--theme_dark {}
					&--theme_light {}
				}
			`,
			warnings: [
				{
					message: `Expected "&_large" to be nested inside "&--size" (line 3). (${ruleName})`,
					line: 2, column: 2, endLine: 2, endColumn: 15,
				},
				{
					message: `Expected "&_dark" to be nested inside "&--theme". (${ruleName})`,
					line: 4, column: 2, endLine: 4, endColumn: 15,
				},
				{
					message: `Expected "&_light" to be nested inside "&--theme". (${ruleName})`,
					line: 5, column: 2, endLine: 5, endColumn: 16,
				},
			],
		},
		{
			description: 'Requires complete entity owners for direct targets with functional conditions',
			code: `
				.block:is(:hover, :focus) {}

				.block:has(.icon, .badge) {}

				.block:not(.disabled, .loading) {}

				.block__title:nth-child(2n of :is(.is-active, .is-current)) {}
			`,
			warnings: [
				{ message: messages.detached('.block:is(:hover, :focus)', [{ selector: '.block' }], []) },
				{ message: messages.detached('.block:has(.icon, .badge)', [{ selector: '.block' }], []) },
				{ message: messages.detached('.block:not(.disabled, .loading)', [{ selector: '.block' }], []) },
				{ message: messages.detached(
					'.block__title:nth-child(2n of :is(.is-active, .is-current))',
					[{ selector: '.block__title' }],
					[{ selector: '.block' }, { selector: '.block__title' }],
				) },
			],
		},
		{
			description: 'Checks local extensions after an unrelated standalone element',
			code: `
				.early__item {}

				.component {}

				.component__label:hover {}
			`,
			warnings: [
				{ line: 1, message: messages.detached('.early__item', [{ selector: '.early' }], []) },
				{
					line: 5,
					message: messages.detached('.component__label:hover', [{ selector: '.component__label' }], [
						{ selector: '.component', line: 3 }, { selector: '.component__label' },
					]),
				},
			],
		},
		{
			description: 'Reports the nearest missing owner independently for every block and entity kind',
			code: `
				.alpha {}

				.block {
					&__title {}
					&__title--active {}
					&__title--theme_dark {}
					&__title--active:hover {}
				}
			`,
			warnings: [
				{
					message: `Expected "&--active" to be nested inside "&__title" (line 4). (${ruleName})`,
					line: 5, column: 2, endLine: 5, endColumn: 18,
				},
				{
					message: `Expected "&--theme_dark" to be nested inside "&__title" (line 4). (${ruleName})`,
					line: 6, column: 2, endLine: 6, endColumn: 22,
				},
				{
					message: `Expected ":hover" to be nested inside "&__title--active" (line 5). (${ruleName})`,
					line: 7, column: 18, endLine: 7, endColumn: 24,
				},
			],
		},
		{
			description: 'Requires existing modifier-name groups even when declared after their values',
			code: `
				.block {
					&--theme_dark {}
					&--theme {}
					&__title {
						&--theme_dark {}
						&--theme {}
					}
				}
			`,
			warnings: [
				{
					message: `Expected "&_dark" to be nested inside "&--theme" (line 3). (${ruleName})`,
					line: 2, column: 2, endLine: 2, endColumn: 15,
				},
				{
					message: `Expected "&_dark" to be nested inside "&--theme" (line 6). (${ruleName})`,
					line: 5, column: 3, endLine: 5, endColumn: 16,
				},
			],
		},
		{
			description: 'Requires a shared modifier-name group for distinct values of block and element modifiers',
			code: `
				.block {
					&--theme_dark {}
					&--theme_light {}
					&__title {
						&--theme_dark {}
						&--theme_light {}
					}
				}
			`,
			warnings: [
				{
					message: `Expected "&_dark" to be nested inside "&--theme". (${ruleName})`,
					line: 2, column: 2, endLine: 2, endColumn: 15,
				},
				{
					message: `Expected "&_light" to be nested inside "&--theme". (${ruleName})`,
					line: 3, column: 2, endLine: 3, endColumn: 16,
				},
				{
					message: `Expected "&_dark" to be nested inside "&--theme". (${ruleName})`,
					line: 5, column: 3, endLine: 5, endColumn: 16,
				},
				{
					message: `Expected "&_light" to be nested inside "&--theme". (${ruleName})`,
					line: 6, column: 3, endLine: 6, endColumn: 17,
				},
			],
		},
		{
			description: 'Rejects foreign blocks and sibling entities despite a matching outer block',
			code: `
				.other {
					@at-root .block__title {}
				}

				.block {
					&__other {
						@at-root .block__title--theme_dark {}
					}
				}
			`,
			warnings: [
				{ message: messages.detached('.block__title', [{ selector: '.block', line: 5 }], []) },
				{
					message: messages.detached(
						'.block__title--theme_dark',
						[{ selector: '.block__title', line: 2 }],
						[],
					),
				},
			],
		},
		{
			description: 'Rejects lexical owners without a BEM target, including exclusion and relational conditions',
			code: `
				main {
					@at-root .block__title {}
				}

				:not(.block) {
					@at-root .block__title {}
				}

				:has(.block) {
					@at-root .block__title {}
				}
			`,
			warnings: [
				{ line: 2, message: messages.detached('.block__title', [{ selector: '.block' }], []) },
				{ line: 6, message: messages.detached('.block__title', [{ selector: '.block' }], []) },
				{ line: 10, message: messages.detached('.block__title', [{ selector: '.block' }], []) },
			],
		},
		{
			description: 'Does not hide foreign lexical ownership behind functional conditions',
			code: `
				.other {
					&:is(:hover, :focus) {
						@at-root .block__title {}
					}
				}
			`,
			message: messages.detached('.block__title', [{ selector: '.block' }], []),
			line: 3,
		},
		{
			description: 'Reports a local extension inside a query that removes emitted ancestry',
			code: `
				.block {
					@at-root (without: rule) {
						.block__title:hover {}
					}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
				line: 3, column: 16, endLine: 3, endColumn: 22,
			}],
		},
		{
			description: 'Preserves source ranges after a nest at-rule prefix',
			code: `
				.block {
					@nest &__title:hover {}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
				line: 2, column: 16, endLine: 2, endColumn: 22,
			}],
		},
		{
			description: 'Reports only the first failing expansion of one authored branch',
			code: `
				.alpha, .beta {
					&__title:hover {}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside ".alpha__title". (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 16,
			}],
		},
		{
			description: 'Checks every lexical owner when hoisted selector expansions coincide',
			code: `
				.block, .other {
					@at-root .block__title {}
				}
			`,
			message: messages.detached('.block__title', [{ selector: '.block', line: 1 }], []),
		},
		{
			description: 'Preserves separate authored branches even when their resolved selectors match',
			code: `
				.block {
					&__title:hover, &__title:hover {}
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
					line: 2, column: 10, endLine: 2, endColumn: 16,
				},
				{
					message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
					line: 2, column: 26, endLine: 2, endColumn: 32,
				},
			],
		},
	],
});

testRule({
	description: 'Flat modifier-value policies under inherited context',
	config: [true, { nesting: {
		blockModifierValue: ['block'],
		elementModifierValue: ['element'],
	} }],
	reject: [{
		description: 'Requires values directly inside their base entity despite the external context',
		code: `
			.layout .block {
				&--theme {
					&_dark {}
				}
				&__title {
					&--theme {
						&_dark {}
					}
				}
			}
		`,
		warnings: [
			{ message: messages.detached('.block--theme_dark', [{ selector: '.block', line: 1 }], []),
				line: 3, column: 3, endLine: 3, endColumn: 9 },
			{ message: messages.detached('.block__title--theme_dark', [{ selector: '.block__title', line: 5 }], []),
				line: 7, column: 4, endLine: 7, endColumn: 10 },
		],
	}],
});

testRule({
	description: 'Custom policies allowing grouped and ungrouped modifier values',
	config: [true, { nesting: ungroupedValuesNesting }],
	accept: [
		{
			description: 'Accepts both modifier-value forms under their immediate owners',
			code: `
				.block {
					&__title {
						&--theme_light {}
						&--theme {
							&_dark {
								&:hover {}
							}
						}
					}
				}
			`,
		},
	],
	reject: [
		{
			description: 'Shows complete shortest paths to a declared block for values and states',
			code: `
				.block {}

				.block__title--theme_dark {}

				.block__label--theme_dark:hover {}
			`,
			warnings: [
				{
					message: `Expected nesting: ".block" (line 1) → "&__title" → "&--theme_dark". (${ruleName})`,
					line: 3, column: 1, endLine: 3, endColumn: 26,
				},
				{
					message: `Expected nesting: ".block" (line 1) → "&__label" → "&--theme_dark" → "&:hover". (${ruleName})`,
					line: 5, column: 1, endLine: 5, endColumn: 32,
				},
			],
		},
		{
			description: 'Includes every missing owner when no block is declared',
			code: `
				.block__other {}

				.block__title--active:hover {}
			`,
			warnings: [
				{ message: messages.detached('.block__other', [{ selector: '.block' }], []) },
				{
					message: messages.detached('.block__title--active:hover', [{ selector: '.block__title--active' }], [
						{ selector: '.block' },
						{ selector: '.block__title' },
						{ selector: '.block__title--active' },
					]),
				},
			],
		},
		{
			description: 'Uses an existing modifier-name owner without requiring its missing base',
			code: `
				.block--theme {}

				.block--theme_dark {}

				.block--theme_light:hover {}
			`,
			warnings: [
				{ message: messages.detached('.block--theme', [{ selector: '.block' }], []) },
				{
					message: messages.detached(
						'.block--theme_dark', [{ selector: '.block' }, { selector: '.block--theme', line: 1 }], [],
					),
				},
				{
					message: messages.detached('.block--theme_light:hover', [{ selector: '.block--theme_light' }], [
						{ selector: '.block--theme', line: 1 },
						{ selector: '.block--theme_light' },
					]),
				},
			],
		},
		{
			description: 'Locates later owners by authored branch and keeps the first declaration',
			code: `
				.block {
					$b: #{&};

					&__title--theme_dark {}

					@at-root #{$b}__title,
						#{$b}__label {}

					&__title {
						&--theme {}
					}

					&__label:hover {}
				}
			`,
			warnings: [
				{
					message: 'Expected "&__title--theme_dark" to be nested inside "&__title" (line 6)'
						+ ` or "&__title--theme" (line 10). (${ruleName})`,
					line: 4, column: 2, endLine: 4, endColumn: 22,
				},
				{
					message: `Expected ":hover" to be nested inside "&__label" (line 7). (${ruleName})`,
					line: 13, column: 10, endLine: 13, endColumn: 16,
				},
			],
		},
	],
});

for (const options of [
	{ nesting: { ...ungroupedValuesNesting, element: [{ parent: 'block', when: 'exists' }] } },
	{ nesting: ungroupedValuesNesting, ignore: ['.block__title'] },
] satisfies SecondaryOption[]) {
	testRule({
		description: `Custom paths respect standalone owner exceptions ${JSON.stringify(options)}`,
		config: [true, options],
		reject: [{
			description: 'Does not require a block when the missing element can stand alone',
			code: `
				.block__title--active {}
			`,
			message: messages.detached('.block__title--active', [{ selector: '.block__title' }], []),
		}],
	});
}

testCssRule({
	description: 'Native CSS ignores structural SCSS requirements',
	config: true,
	accept: [
		{
			description: 'Accepts bare nesting selectors alone and in a selector list',
			code: `
				.card__table {
					& { display: block; }
					&, td { color: red; }
				}
			`,
		},
		{
			description: 'Accepts standalone entities with their nested local extensions',
			code: `
				.block__title {
					&:hover {}
				}

				.block__title--active {}

				.block__title--theme_dark {}
			`,
		},
	],
	reject: [
		{
			description: 'Keeps complete CSS parents and locates only declared ones',
			code: `
				.base-image--preloader {}
				.base-image--preloader:not(.is-loaded) {}
				.card__title--active:hover {}
			`,
			warnings: [
				{
					message: `Expected ":not(.is-loaded)" to be nested inside ".base-image--preloader" (line 1). (${ruleName})`,
					line: 2, column: 23, endLine: 2, endColumn: 39,
				},
				{
					message: `Expected ":hover" to be nested inside ".card__title--active". (${ruleName})`,
					line: 3, column: 21, endLine: 3, endColumn: 27,
				},
			],
		},
		{
			description: 'Points a detached extension to the original declaration when it contains a bare nesting selector',
			code: `
				.card__table {
					& { display: block; }
				}

				.card__table:hover {}
			`,
			line: 5,
			message: messages.detached('.card__table:hover', [{ selector: '.card__table', line: 1 }], []),
		},
		{
			description: 'Requires local extensions to remain inside their complete entity',
			code: `
				.block:hover {}

				.block:has(.icon, .badge) {}

				.block__title--active::before {}
			`,
			warnings: [
				{ message: messages.detached('.block:hover', [{ selector: '.block' }], []) },
				{ message: messages.detached('.block:has(.icon, .badge)', [{ selector: '.block' }], []) },
				{ message: messages.detached('.block__title--active::before', [{ selector: '.block__title--active' }], []) },
			],
		},
		{
			description: 'Checks local CSS extensions under inherited context',
			code: `
				.layout .block {
					&:hover {}
					&.block__title:hover {}
					&.block--wide:hover {}
				}
			`,
			warnings: [{
				message: messages.detached('.block.block--wide:hover', [{ selector: '.block--wide' }], []),
				line: 4, column: 15, endLine: 4, endColumn: 21,
			}],
		},
		{
			description: 'References compatible CSS owners without borrowing declarations from sibling layers or scopes',
			code: `
				.card {}

				@container (width > 20rem) {
					.card {}
					.card:hover {}
				}

				@layer base {
					.button {}
				}

				@layer components {
					.button:hover {}
				}

				@scope (.light) {
					.title {}
				}

				@scope (.dark) {
					.title:hover {}
				}
			`,
			warnings: [
				{ message: messages.detached('.card:hover', [{ selector: '.card', line: 4 }], []) },
				{ message: messages.detached('.button:hover', [{ selector: '.button' }], []) },
				{ message: messages.detached('.title:hover', [{ selector: '.title' }], []) },
			],
		},
	],
});

testRule({
	description: 'Conditional block ownership without a fallback',
	config: [true, {
		nesting: { element: [{ parent: 'block', when: 'exists' }] },
		ignore: ['.block', '.block--compact'],
	}],
	accept: [
		{
			description: 'Skips incomplete selectors without inventing owners or source ranges',
			code: `
				.block-- {}

				> {
					.block__title:hover {}
				}

				.block__title {
					&--active {
						> {}
					}
				}
			`,
		},
		{
			description: 'Only counts explicit base targets as block declarations',
			code: `
				.block--compact {}

				.block:hover {}

				.block:has(.icon, .badge) {}

				.block .other {}

				#{$unknown} {}

				@supports (display: grid) {
					.block__title {
						&:hover {}
					}
				}
			`,
		},
		{
			description: 'Allows a foreign lexical owner when the required block does not exist',
			code: `
				.other {
					@at-root .block__title {}
				}
			`,
		},
		{
			description: 'Does not count a block declared only inside a narrower conditional region',
			code: `
				.block__title {}

				@supports (display: grid) {
					.block {}
				}
			`,
		},
	],
	reject: [
		{
			description: 'Counts later ignored declarations in the same context and outer contexts',
			code: `
				@supports (display: grid) {
					.block__title {}
					.block {}
				}

				@media (width <= 85px) {
					.block__label {}
				}

				.block {}
			`,
			warnings: [
				{ message: messages.detached('.block__title', [{ selector: '.block', line: 3 }], []) },
				{ message: messages.detached('.block__label', [{ selector: '.block', line: 10 }], []) },
			],
		},
		{
			description: 'Still requires owners for modifiers and local extensions',
			code: `
				.block__title--active {}

				.block__title:hover {}
			`,
			warnings: [
				{ message: messages.detached('.block__title--active', [{ selector: '.block__title' }], []) },
				{ message: messages.detached('.block__title:hover', [{ selector: '.block__title' }], []) },
			],
		},
	],
});

testRule({
	description: 'Canonical target exclusions',
	config: [true, { ignore: [' .block__legacy ', '.vendor-*', /^\.block__ignored/] }],
	accept: [
		{
			description: 'Matches exact targets, wildcards, and regular expressions while retaining ignored owners',
			code: `
				.block__legacy:hover {}

				.block__legacy {
					&--active {}
				}

				.vendor-card__title:hover {}

				.block__ignored:hover {}
			`,
		},
	],
	reject: [
		{
			description: 'Does not implicitly ignore modifiers or descendants',
			code: `
				.other {
					@at-root .block__legacy:hover {}
					@at-root .block__legacy--active {}
				}

				.block__legacy {
					@at-root .block__other:hover {}
				}
			`,
			warnings: [
				{
					message: messages.detached('.block__legacy--active', [{ selector: '.block__legacy', line: 6 }], []),
				},
				{ message: messages.detached('.block__other:hover', [{ selector: '.block__other' }], [
					{ selector: '.block' }, { selector: '.block__other' },
				]) },
			],
		},
	],
});

testRule({
	description: 'String ignore patterns',
	config: [true, { ignore: ['/ignored/', '.block__tit'] }],
	accept: [{
		description: 'Recognizes string-form regular expressions',
		code: `
			.block__ignored:hover {}
		`,
	}],
	reject: [
		{
			description: 'Still requires complete matches for plain strings',
			code: `
				.block__title {}
			`,
			message: messages.detached('.block__title', [{ selector: '.block' }], []),
		},
	],
});

testRule({
	description: 'Overlapping modifier separators',
	config: [true, { separators: { modifier: '--', modifierValue: '-' } }],
	accept: [
		{
			description: 'Uses the base owner when an incomplete modifier resolves only a value',
			code: `
				.block {
					&-- {}
				}
			`,
		},
	],
});

testRule({
	description: 'Explicit modifier-name grouping',
	config: [true, { nesting: {
		blockModifierValue: ['blockModifier'],
		elementModifier: ['element'],
		elementModifierValue: ['elementModifier'],
	} }],
	accept: [{
		description: 'Accepts the full block and element modifier hierarchy',
		code: `
			.block {
				&--theme {
					&_dark {}
				}
				&__title {
					&--theme {
						&_light {}
					}
				}
			}
		`,
	}],
	reject: [{
		description: 'Includes mandatory modifier-name groups in the creation path',
		code: `
			.block--theme_dark {}

			.block__title--theme_dark:hover {}
		`,
		warnings: [
			{ message: messages.detached('.block--theme_dark', [{ selector: '.block--theme' }], [
				{ selector: '.block' }, { selector: '.block--theme' },
			]) },
			{ message: messages.detached('.block__title--theme_dark:hover', [{ selector: '.block__title--theme_dark' }], [
				{ selector: '.block' }, { selector: '.block__title' },
				{ selector: '.block__title--theme' }, { selector: '.block__title--theme_dark' },
			]) },
		],
	}],
});

testRule({
	description: 'Empty structural policies retain local extension ownership',
	config: [true, { nesting: {
		element: [],
		blockModifier: [],
		blockModifierValue: [],
		elementModifier: [],
		elementModifierValue: [],
	} }],
	accept: [{
		description: 'Accepts standalone structural entities and arbitrary lexical placement',
		code: `
			.block__title {}

			.block--active {}

			.block--theme_dark {}

			.block__title--active {
				&:hover {}
			}

			main {
				@at-root .block__title--theme_dark {}
			}
		`,
	}],
	reject: [{
		description: 'Still requires an entity wrapper for states and qualifiers',
		code: `
			.block__title:hover {}

			.block__title--active[aria-current] {}
		`,
		warnings: [
			{ message: messages.detached('.block__title:hover', [{ selector: '.block__title' }], []) },
			{ message: messages.detached(
				'.block__title--active[aria-current]', [{ selector: '.block__title--active' }], [],
			) },
		],
	}],
});

testRule({
	description: 'Empty policies preserve owner evidence and omitted defaults',
	config: [true, { nesting: {
		element: [],
		elementModifier: [{ parent: 'element', when: 'exists' }, 'block'],
	} }],
	reject: [{
		description: 'Uses an unrestricted element as a required owner and still checks block modifiers',
		code: `
			.block__title {}

			.block__title--active {}

			.block--compact {}
		`,
		warnings: [
			{ message: messages.detached('.block__title--active', [{ selector: '.block__title', line: 1 }], []) },
			{ message: messages.detached('.block--compact', [{ selector: '.block' }], []) },
		],
	}],
});

testRule({
	description: 'Ordered conditions and unconditional alternatives',
	config: [true, { nesting: {
		element: [{ parent: 'block', when: 'exists' }],
		elementModifier: [{ parent: 'element', when: 'exists' }, 'block'],
		elementModifierValue: [
			{ parent: 'element', when: 'exists' },
			{ parent: 'elementModifier', when: 'exists' },
			'block',
		],
	} }],
	accept: [{
		description: 'Leaves unmatched conditional-only policies unrestricted and applies unconditional fallbacks',
		code: `
			main {
				@at-root .external__title {}
			}

			.block {
				&__title--active {}
			}
		`,
	}],
	reject: [
		{
			description: 'Requires the first active parent even when later parents or fallbacks already own the target',
			code: `
				.block {
					&__title--active {}
					&__title--theme {
						&_dark {}
					}
					&__title {}
				}
			`,
			warnings: [
				{
					message: `Expected "&--active" to be nested inside "&__title" (line 6). (${ruleName})`,
					line: 2, column: 2, endLine: 2, endColumn: 18,
				},
				{
					message: `Expected "&--theme" to be nested inside "&__title" (line 6). (${ruleName})`,
					line: 3, column: 2, endLine: 3, endColumn: 17,
				},
				{
					message: `Expected "&--theme_dark" to be nested inside ".block__title" (line 6). (${ruleName})`,
					line: 4, column: 3, endLine: 4, endColumn: 9,
				},
			],
		},
		{
			description: 'Reports a later expansion when its conditional owner becomes mandatory',
			code: `
				.alpha, .beta {
					&__title--active {}
				}

				.beta {
					&__title {}
				}
			`,
			warnings: [{
				message: `Expected "&--active" to be nested inside ".beta__title" (line 6). (${ruleName})`,
				line: 2, column: 2, endLine: 2, endColumn: 18,
			}],
		},
		{
			description: 'Rejects an unrelated selector owner when a fallback requires the block',
			code: `
				main {
					@at-root .block__title--active {}
				}
			`,
			message: messages.detached('.block__title--active', [{ selector: '.block' }], []),
		},
	],
});

const fluidNesting = {
	element: [{ parent: 'block', when: ['exists', 'shared'] }],
	blockModifier: [{ parent: 'block', when: ['exists', 'shared'] }],
	blockModifierValue: [
		{ parent: 'blockModifier', when: ['exists', 'shared'] },
		{ parent: 'block', when: ['exists', 'shared'] },
	],
	elementModifier: [
		{ parent: 'element', when: ['exists', 'shared'] },
		{ parent: 'block', when: ['exists', 'shared'] },
	],
	elementModifierValue: [
		{ parent: 'elementModifier', when: ['exists', 'shared'] },
		{ parent: 'element', when: ['exists', 'shared'] },
		{ parent: 'block', when: ['exists', 'shared'] },
	],
} satisfies SecondaryOption['nesting'];

testRule({
	description: 'Fluid ownership from existing parents and shared structural branches',
	config: [true, { nesting: fluidNesting }],
	accept: [
		{
			description: 'Excludes duplicates, local extensions, other blocks, and relational overrides from shared evidence',
			code: `
				.block__title--theme_dark {
					&:hover {}
				}

				.block__title--theme_dark {}

				.other__title {}

				.layout .block__label {}

				.layout .contextual {
					&--theme_dark {}
				}

				.layout .contextual--theme_light:hover {}
			`,
		},
		{
			description: 'Treats a declared modifier group as one branch under its absent element',
			code: `
				.block__title--theme {
					&_dark {}
					&_light {}
				}
			`,
		},
		{
			description: 'Accepts descendants grouped under each required shared parent',
			code: `
				.block {
					&__title {
						&--large {}
						&--small {}
					}
					&__label {}
				}
			`,
		},
		{
			description: 'Does not impose contextual explicit targets on unconditional declarations',
			code: `
				.block__title--active {}

				:is(.dark, .light) .block__title {}
			`,
		},
	],
	reject: [
		{
			description: 'Requires a block for distinct elements including elements implied by modifiers',
			code: `
				.block__title--active {}

				.block__label--active {}
			`,
			warnings: [
				{ message: messages.detached('.block__title--active', [{ selector: '.block' }], []) },
				{ message: messages.detached('.block__label--active', [{ selector: '.block' }], []) },
			],
		},
		{
			description: 'Groups distinct modifier values without proposing a redundant element or block',
			code: `
				.block__title--theme_dark {}

				.block__title--theme_light {}
			`,
			warnings: [
				{ message: messages.detached('.block__title--theme_dark', [{ selector: '.block__title--theme' }], []) },
				{ message: messages.detached('.block__title--theme_light', [{ selector: '.block__title--theme' }], []) },
			],
		},
		{
			description: 'Includes the element when distinct modifier groups remain after grouping values',
			code: `
				.block__title--size_large {}

				.block__title--size_small {}

				.block__title--theme_dark {}

				.block__title--theme_light {}
			`,
			warnings: ['size_large', 'size_small', 'theme_dark', 'theme_light'].map((modifier) => ({
				message: messages.detached(
					`.block__title--${modifier}`, [{ selector: `.block__title--${modifier.split('_')[0]}` }], [
						{ selector: '.block__title' }, { selector: `.block__title--${modifier.split('_')[0]}` },
					],
				),
			})),
		},
	],
});

testRule({
	description: 'Conditional diagnostics account for newly created ancestors',
	config: [true, { nesting: {
		elementModifier: [
			{ parent: 'block', when: 'exists' },
			'element',
		],
	} }],
	reject: [{
		description: 'Omits an intermediate parent made unnecessary by creating the block',
		code: `
			.block__title--active:hover {}
		`,
		message: messages.detached('.block__title--active:hover', [{ selector: '.block__title--active' }], [
			{ selector: '.block' }, { selector: '.block__title--active' },
		]),
	}],
});


testRule({
	description: 'Ignored structural targets remain shared evidence',
	config: [true, { nesting: { element: [{ parent: 'block', when: 'shared' }] }, ignore: ['.block__legacy'] }],
	reject: [{
		description: 'Requires a shared block for the remaining checked element',
		code: `
			.block__legacy {}

			.block__title {}
		`,
		message: messages.detached('.block__title', [{ selector: '.block' }], []),
	}],
});
