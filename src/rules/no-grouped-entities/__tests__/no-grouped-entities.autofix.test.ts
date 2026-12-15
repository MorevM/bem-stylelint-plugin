import rule from '../no-grouped-entities.ts';

const { ruleName, messages } = rule;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const testCssRule = createTestRule({ ruleName });
const autofix = { enabled: true };

const invoice = `
	.invoice {
		&__subtotal,
		&__total {
			text-align: end;
		}

		&__line {
			text-align: start;
		}

		&__total {
			font-weight: 700;
		}
	}
`;
const extendedInvoice = `${invoice}
	.muted {
		@extend .invoice__line;
	}
`;
const warnings = [{
	message: messages.redeclared('.invoice__total', 11),
	line: 3, column: 2,
	endLine: 3, endColumn: 10,
}];

testRule({
	description: 'Keeps autofix off by default',
	config: true,
	reject: [{ code: invoice, warnings, fixed: { unchanged: true } }],
});

testRule({
	description: 'Honors the Stylelint disableFix option',
	config: [true, { autofix, disableFix: true }],
	reject: [{ code: invoice, warnings, fixed: { unchanged: true } }],
});

testRule({
	description: 'Keeps autofix off by default in strict mode',
	config: [true, { strict: true }],
	reject: [{
		code: invoice,
		fixed: { unchanged: true },
		warnings: [{
			message: messages.grouped('.invoice__total', '.invoice__subtotal'),
			line: 3, column: 2,
			endLine: 3, endColumn: 10,
		}],
	}],
});

testRule({
	description: 'Splits strict groups in place and reuses an owner created by a previous split',
	config: [true, { autofix, strict: true, allowGroups: [['&__previous', '&__next']] }],
	reject: [{
		code: `
			.card {
				&__title,
				&__label {
					color: navy;
				}

				&__label,
				&__caption {
					font-weight: 700;
				}

				&__previous, &__next {
					color: teal;
				}
			}
		`,
		fixed: `
			.card {
				&__title {
					color: navy;
				}

				&__label {
					color: navy;
					font-weight: 700;
				}

				&__caption {
					font-weight: 700;
				}

				&__previous, &__next {
					color: teal;
				}
			}
		`,
		warnings: [
			{
				message: messages.grouped('.card__label', '.card__title'),
				line: 3, column: 2,
				endLine: 3, endColumn: 10,
			},
			{
				message: messages.grouped('.card__caption', '.card__label'),
				line: 8, column: 2,
				endLine: 8, endColumn: 12,
			},
		],
	}],
});

testRule({
	description: 'Splits modifier values under a nested element and modifier in strict mode',
	config: [true, { autofix, strict: true }],
	reject: [{
		code: `
			.card {
				&__item {
					@container (width > 640px) {
						&--size {
							&_s,
							&_m {
								padding: 4px;
							}
						}
					}
				}
			}
		`,
		fixed: `
			.card {
				&__item {
					@container (width > 640px) {
						&--size {
							&_s {
								padding: 4px;
							}
							&_m {
								padding: 4px;
							}
						}
					}
				}
			}
		`,
		warnings: [{
			message: messages.grouped('.card__item--size_m', '.card__item--size_s'),
			line: 6, column: 5,
			endLine: 6, endColumn: 8,
		}],
	}],
});

testRule({
	description: 'Splits a state and a modifier without moving the state into the parent element',
	config: [true, { autofix, strict: true }],
	reject: [{
		code: `
			.nav {
				&__link {
					&:focus-visible,
					&--collapsed {
						color: navy;
					}
				}
			}
		`,
		fixed: `
			.nav {
				&__link {
					&:focus-visible {
						color: navy;
					}
					&--collapsed {
						color: navy;
					}
				}
			}
		`,
		warnings: [{
			message: messages.grouped('.nav__link--collapsed', '.nav__link:focus-visible'),
			line: 4, column: 3,
			endLine: 4, endColumn: 15,
		}],
	}],
});

testCssRule({
	description: 'Strict groups in flat CSS',
	config: [true, { autofix, strict: true }],
	reject: [
		{
			description: 'Preserves commas in functions and attributes and splits all top-level branches',
			code: `
				.theme .nav__link:is(:hover, :focus),
				.nav__link[data-label="a,b"],
				.nav__link--active,
				button {
					color: navy;
				}
			`,
			fixed: `
				.theme .nav__link:is(:hover, :focus) {
					color: navy;
				}
				.nav__link[data-label="a,b"] {
					color: navy;
				}
				.nav__link--active {
					color: navy;
				}
				button {
					color: navy;
				}
			`,
			warnings: [{
				message: messages.grouped('.nav__link--active', '.theme .nav__link:is(:hover,:focus)'),
				line: 3, column: 1,
				endLine: 3, endColumn: 19,
			}],
		},
		{
			description: 'Keeps an existing list of states separate from a new standalone state',
			code: `
				.nav__link:hover,
				.nav__link:focus-visible {
					color: gray;
				}

				.nav__link:focus-visible,
				.nav__link--collapsed {
					color: navy;
				}
			`,
			fixed: `
				.nav__link:hover,
				.nav__link:focus-visible {
					color: gray;
				}

				.nav__link:focus-visible {
					color: navy;
				}

				.nav__link--collapsed {
					color: navy;
				}
			`,
			warnings: [{
				message: messages.grouped('.nav__link--collapsed', '.nav__link:focus-visible'),
				line: 7, column: 1,
				endLine: 7, endColumn: 22,
			}],
		},
		{
			description: 'Merges only the matching state and leaves the base rule alone',
			code: `
				.nav__link {
					color: gray;
				}

				.nav__link:focus-visible,
				.nav__link--collapsed {
					color: navy;
				}

				.nav__link:focus-visible {
					outline: solid;
				}
			`,
			fixed: `
				.nav__link {
					color: gray;
				}

				.nav__link--collapsed {
					color: navy;
				}

				.nav__link:focus-visible {
					color: navy;
					outline: solid;
				}
			`,
			warnings: [{
				message: messages.grouped('.nav__link--collapsed', '.nav__link:focus-visible'),
				line: 6, column: 1,
				endLine: 6, endColumn: 22,
			}],
		},
		{
			description: 'Merges the first branch and creates one rule for each remaining branch in order',
			code: `
				.card__title {
					font-weight: 700;
				}

				.card__title,
				.card__label,
				.badge {
					color: navy;
					line-height: 1.5;
				}
			`,
			fixed: `
				.card__title {
					font-weight: 700;
					color: navy;
					line-height: 1.5;
				}

				.card__label {
					color: navy;
					line-height: 1.5;
				}

				.badge {
					color: navy;
					line-height: 1.5;
				}
			`,
			warnings: [
				{
					message: messages.grouped('.card__label', '.card__title'),
					line: 6, column: 1,
					endLine: 6, endColumn: 13,
				},
				{
					message: messages.grouped('.badge', '.card__title'),
					line: 7, column: 1,
					endLine: 7, endColumn: 7,
				},
			],
		},
		{
			description: 'Keeps the group when an intervening utility blocks the merge',
			code: `
				.invoice__subtotal,
				.invoice__total {
					text-align: end;
				}

				.muted {
					text-align: start;
				}

				.invoice__total {
					font-weight: 700;
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.grouped('.invoice__total', '.invoice__subtotal'),
				line: 2, column: 1,
				endLine: 2, endColumn: 16,
			}],
		},
	],
});

testRule({
	description: 'Consolidates declarations in SCSS',
	config: [true, { autofix }],
	reject: [
		{
			description: 'Merges an exact nested state in a local variant group',
			code: `
				.nav {
					&__link {
						&:focus-visible,
						&--collapsed {
							color: navy;
						}

						&:focus-visible {
							outline: solid;
						}
					}
				}
			`,
			fixed: `
				.nav {
					&__link {
						&--collapsed {
							color: navy;
						}

						&:focus-visible {
							color: navy;
							outline: solid;
						}
					}
				}
			`,
			warnings: [{
				message: messages.redeclared('&:focus-visible', 8),
				line: 3, column: 3,
				endLine: 3, endColumn: 18,
			}],
		},
		{
			description: 'Merges a repeated modifier inside its element rule',
			code: `
				.card {
					&__item {
						&--active,
						&--pinned {
							color: navy;
						}

						&--active {
							font-weight: 700;
						}
					}
				}
			`,
			fixed: `
				.card {
					&__item {
						&--pinned {
							color: navy;
						}

						&--active {
							color: navy;
							font-weight: 700;
						}
					}
				}
			`,
			warnings: [{
				message: messages.redeclared('&--active', 8),
				line: 3, column: 3,
				endLine: 3, endColumn: 12,
			}],
		},
		{
			description: 'Keeps a nested modifier group when another modifier can override its color',
			code: `
				.card {
					&__item {
						&--active,
						&--pinned {
							color: navy;
						}

						&--disabled {
							color: gray;
						}

						&--active {
							font-weight: 700;
						}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('&--active', 12),
				line: 3, column: 3,
				endLine: 3, endColumn: 12,
			}],
		},
		{
			description: 'Crosses a different element of the same block even when both set text-align',
			code: invoice,
			warnings,
			fixed: `
				.invoice {
					&__subtotal {
						text-align: end;
					}

					&__line {
						text-align: start;
					}

					&__total {
						text-align: end;
						font-weight: 700;
					}
				}
			`,
		},
		{
			description: 'Keeps the group when an extension can make the intervening selector overlap',
			code: extendedInvoice,
			warnings,
			fixed: { unchanged: true },
		},
		{
			description: 'Keeps a separate state distinct from the base selector',
			code: `
				.invoice {
					&__subtotal,
					&__total {
						text-align: end;
					}

					&__total:hover {
						color: navy;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 7),
				line: 3, column: 2,
				endLine: 3, endColumn: 10,
			}],
		},
		{
			description: 'Treats a contextual selector as another use of its rightmost element',
			code: `
				.invoice {
					&__subtotal,
					&__total {
						text-align: end;
					}

					&__line &__total {
						text-align: start;
					}

					&__total {
						font-weight: 700;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 7),
				line: 3, column: 2,
				endLine: 3, endColumn: 10,
			}],
		},
		{
			description: 'Keeps declarations in their original media context',
			code: `
				.invoice {
					&__subtotal,
					&__total {
						text-align: end;
					}

					@media print {
						&__total {
							font-weight: 700;
						}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 8),
				line: 3, column: 2,
				endLine: 3, endColumn: 10,
			}],
		},
		{
			description: 'Keeps interpolated branches even when their variables resolve to a known class',
			code: `
				.invoice {
					$b: #{&};

					&__subtotal,
					#{$b}__total {
						text-align: end;
					}

					&__total {
						font-weight: 700;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 9),
				line: 5, column: 2,
				endLine: 5, endColumn: 14,
			}],
		},
		{
			description: 'Leaves Sass bindings in their original scope',
			code: `
				.invoice {
					$ink: black;

					&__subtotal,
					&__total {
						color: $ink;
					}

					$ink: navy;
					&__total {
						font-weight: 700;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 10),
				line: 5, column: 2,
				endLine: 5, endColumn: 10,
			}],
		},
		{
			description: 'Preserves a destination covered by a disable directive',
			code: `
				.invoice {
					/* stylelint-disable-next-line @morev/bem/no-grouped-entities */
					&__total {
						font-weight: 700;
					}

					&__subtotal,
					&__total {
						text-align: end;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 3),
				line: 8, column: 2,
				endLine: 8, endColumn: 10,
			}],
		},
	],
});

testCssRule({
	description: 'Uses configured separators and leaves allowed groups intact',
	config: [true, {
		autofix,
		separators: { element: '-', modifier: '_', modifierValue: '_' },
		allowGroups: [['&-previous', '&-next']],
	}],
	reject: [{
		code: `
			.nav-previous, .nav-next {
				color: teal;
			}
			.nav-next {
				font-weight: 700;
			}

			.nav-title, .nav-label {
				color: teal;
			}
			.nav-link {
				color: navy;
			}
			.nav-title {
				font-weight: 700;
			}
		`,
		fixed: `
			.nav-previous, .nav-next {
				color: teal;
			}
			.nav-next {
				font-weight: 700;
			}

			.nav-label {
				color: teal;
			}
			.nav-link {
				color: navy;
			}
			.nav-title {
				color: teal;
				font-weight: 700;
			}
		`,
		warnings: [{
			message: messages.redeclared('.nav-title', 14),
			line: 8, column: 1,
			endLine: 8, endColumn: 11,
		}],
	}],
});

testCssRule({
	description: 'Consolidates declarations in flat CSS',
	config: [true, { autofix }],
	reject: [
		{
			description: 'Keeps the whole group when only one state of a repeated element can move',
			code: `
				.nav__link:hover,
				.nav__link:focus-visible,
				.nav__label {
					color: navy;
				}

				.nav__link:hover {
					outline: solid;
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.nav__link', 7),
				line: 1, column: 1,
				endLine: 1, endColumn: 11,
			}],
		},
		{
			description: 'Matches the complete state selector even when the diagnostic identifies an element',
			code: `
				.card__link:hover,
				.card__label {
					color: navy;
				}

				.card__link:hover {
					outline: solid;
				}
			`,
			fixed: `
				.card__label {
					color: navy;
				}

				.card__link:hover {
					color: navy;
					outline: solid;
				}
			`,
			warnings: [{
				message: messages.redeclared('.card__link', 6),
				line: 1, column: 1,
				endLine: 1, endColumn: 12,
			}],
		},
		{
			description: 'Appends declarations to an earlier rule and preserves both lists in source order',
			code: `
				@media print {
					.invoice__total {
						color: navy;
						font-weight: 700;
					}

					.invoice__subtotal,
					.invoice__total,
					.invoice__tax {
						color: black;
						text-align: end;
					}
				}
			`,
			fixed: `
				@media print {
					.invoice__total {
						color: navy;
						font-weight: 700;
						color: black;
						text-align: end;
					}

					.invoice__subtotal,
					.invoice__tax {
						color: black;
						text-align: end;
					}
				}
			`,
			warnings: [{
				message: messages.redeclared('.invoice__total', 2),
				line: 8, column: 2,
				endLine: 8, endColumn: 17,
			}],
		},
		{
			description: 'Leaves the group intact when a utility can override the same property',
			code: `
				.invoice__subtotal,
				.invoice__total {
					text-align: end;
				}

				.muted {
					text-align: start;
				}

				.invoice__total {
					font-weight: 700;
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: messages.redeclared('.invoice__total', 10),
				line: 2, column: 1,
				endLine: 2, endColumn: 16,
			}],
		},
		{
			description: 'Moves both branches once when each has a separate owner',
			code: `
				.card__title {
					color: navy;
				}

				.card__title,
				.card__label {
					font-weight: 700;
				}

				.card__label {
					color: teal;
				}
			`,
			fixed: `
				.card__title {
					color: navy;
					font-weight: 700;
				}

				.card__label {
					font-weight: 700;
					color: teal;
				}
			`,
			warnings: [
				{
					message: messages.redeclared('.card__title', 1),
					line: 5, column: 1,
					endLine: 5, endColumn: 13,
				},
				{
					message: messages.redeclared('.card__label', 10),
					line: 6, column: 1,
					endLine: 6, endColumn: 13,
				},
			],
		},
	],
});
