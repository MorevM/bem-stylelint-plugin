import { noChainedEntities, noDetachedEntities } from '#rules';

const { ruleName, messages } = noChainedEntities;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });

testRule({
	description: 'Autofix with no-detached-entities',
	config: [true, { autofix: { enabled: true, removeEmptyParents: false } }],
	extraRules: {
		[noDetachedEntities.ruleName]: true,
	},
	reject: [{
		description: 'Resolves both nesting violations by moving the icon after the title',
		code: `
			.card {
				&__title {
					color: red;

					&-icon {
						color: blue;
					}
				}
			}
		`,
		fixed: {
			code: `
				.card {
					&__title {
						color: red;
					}

					&__title-icon {
						color: blue;
					}
				}
			`,
			warnings: [],
		},
		warnings: [
			{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			},
			{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: noDetachedEntities.messages.detached('.card__title-icon', [{ selector: '.card', line: 1 }], []),
			},
		],
	}],
});

testRule({
	description: 'Parent selectors',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Keeps an outer selector list intact',
			code: `
				.card,
				.panel {
					&__title {
						&-icon {
							color: red;
						}
					}
				}
			`,
			fixed: `
				.card,
				.panel {
					&__title {}
					&__title-icon {
						color: red;
					}
				}
			`,
			warnings: [{
				line: 4, column: 3,
				endLine: 4, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Joins all branches in source order without dropping their context',
			code: `
				.card {
					.theme &__title,
					&__heading {
						&-icon {
							color: red;
						}
					}
				}
			`,
			fixed: `
				.card {
					.theme &__title,
					&__heading {}
					.theme &__title-icon,
					&__heading-icon {
						color: red;
					}
				}
			`,
			warnings: [
				{
					line: 4, column: 3,
					endLine: 4, endColumn: 9,
					message: messages.element('&-icon', '&__title-icon'),
				},
				{
					line: 4, column: 3,
					endLine: 4, endColumn: 9,
					message: messages.element('&-icon', '&__heading-icon'),
				},
			],
		},
		{
			description: 'Moves identical suffixes in separate rules independently',
			code: `
				.card {
					&__title {
						&-icon {
							color: red;
						}
					}

					&__title {
						&-icon {
							color: teal;
						}
					}
				}
			`,
			fixed: `
				.card {
					&__title {}
					&__title-icon {
						color: red;
					}

					&__title {}
					&__title-icon {
						color: teal;
					}
				}
			`,
			warnings: [
				{
					line: 3, column: 3,
					endLine: 3, endColumn: 9,
					message: messages.element('&-icon', '&__title-icon'),
				},
				{
					line: 9, column: 3,
					endLine: 9, endColumn: 9,
					message: messages.element('&-icon', '&__title-icon'),
				},
			],
		},
		{
			description: 'Preserves the implicit descendant of an interpolated block reference',
			code: `
				.card {
					$b: #{&};

					#{$b}__title {
						&-icon {
							color: red;
						}
					}
				}
			`,
			fixed: `
				.card {
					$b: #{&};

					#{$b}__title {}
					#{$b}__title-icon {
						color: red;
					}
				}
			`,
			warnings: [{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps a selector comment and stays inside the same media query',
			code: `
				.card {
					@media screen {
						&__title {
							&-icon /* Icon */ {
								color: red;
							}
						}
					}
				}
			`,
			fixed: `
				.card {
					@media screen {
						&__title {}
						&__title-icon /* Icon */ {
							color: red;
						}
					}
				}
			`,
			warnings: [{
				line: 4, column: 4,
				endLine: 4, endColumn: 10,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
	],
});

testRule({
	description: 'Autofix',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Writes a complete class at the root',
			code: `
				.card {
					color: red;

					&-list {
						display: grid;
					}
				}
			`,
			fixed: `
				.card {
					color: red;
				}

				.card-list {
					display: grid;
				}
			`,
			warnings: [{
				line: 4, column: 2,
				endLine: 4, endColumn: 8,
				message: messages.block('&-list', '.card-list'),
			}],
		},
		{
			description: 'Reports the remaining mixed selector at its new position after autofix',
			code: `
				.card {
					&__title {
						&-text {
							&-icon, .help {}
						}
					}
				}
			`,
			fixed: {
				code: `
					.card {
						&__title {}
						&__title-text {
							&-icon, .help {}
						}
					}
				`,
				warnings: [{
					line: 4, column: 3,
					endLine: 4, endColumn: 9,
					message: messages.element('&-icon', '&__title-text-icon'),
				}],
			},
			warnings: [
				{
					line: 3, column: 3,
					endLine: 3, endColumn: 9,
					message: messages.element('&-text', '&__title-text'),
				},
				{
					line: 4, column: 4,
					endLine: 4, endColumn: 10,
					message: messages.element('&-icon', '&__title-text-icon'),
				},
			],
		},
		{
			description: 'Keeps the modifier name when its value starts in the same selector',
			code: `
				.card {
					&--size_extra {
						&-large {
							padding: 8px;
						}
					}
				}
			`,
			fixed: `
				.card {
					&--size_extra {}
					&--size_extra-large {
						padding: 8px;
					}
				}
			`,
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 10,
				message: messages.modifierValue('&-large', '&--size_extra-large'),
			}],
		},
		{
			description: 'Distinguishes identical values on different modifiers in a list',
			code: `
				.card {
					&--size_extra,
					&--width_extra {
						&-large {}
					}
				}
			`,
			fixed: `
				.card {
					&--size_extra,
					&--width_extra {}
					&--size_extra-large,
					&--width_extra-large {}
				}
			`,
			warnings: [
				{
					line: 4, column: 3,
					endLine: 4, endColumn: 10,
					message: messages.modifierValue('&-large', '&--size_extra-large'),
				},
				{
					line: 4, column: 3,
					endLine: 4, endColumn: 10,
					message: messages.modifierValue('&-large', '&--width_extra-large'),
				},
			],
		},
		{
			description: 'Preserves the import when the suffix uses only literal declarations',
			code: `
				.card {
					&__title {
						@import "palette";

						&-icon {
							color: red;
						}
					}
				}
			`,
			fixed: `
				.card {
					&__title {
						@import "palette";
					}

					&__title-icon {
						color: red;
					}
				}
			`,
			warnings: [{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps the suffix in place when the import may define $tone',
			code: `
				.card {
					&__title {
						@import "palette";

						&-icon {
							color: $tone;
						}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
	],
});

testRule({
	description: 'Removing empty parents',
	config: [true, { autofix: { enabled: true, removeEmptyParents: true } }],
	reject: [
		{
			description: 'Replaces an empty top-level parent without adding a leading newline',
			code: `
				.card {
					&-list {
						color: red;
					}
				}
			`,
			fixed: `
				.card-list {
					color: red;
				}
			`,
			warnings: [{
				line: 2, column: 2,
				endLine: 2, endColumn: 8,
				message: messages.block('&-list', '.card-list'),
			}],
		},
		{
			description: 'Removes only parents emptied by successive moves',
			code: `
				.card {
					&__body {}

					&__title {
						&-text {
							&-icon {
								color: red;
							}
						}
					}
				}
			`,
			fixed: `
				.card {
					&__body {}

					&__title-text-icon {
						color: red;
					}
				}
			`,
			warnings: [
				{
					line: 5, column: 3,
					endLine: 5, endColumn: 9,
					message: messages.element('&-text', '&__title-text'),
				},
				{
					line: 6, column: 4,
					endLine: 6, endColumn: 10,
					message: messages.element('&-icon', '&__title-text-icon'),
				},
			],
		},
		{
			description: 'Keeps a comment attached to the parent selector',
			code: `
				.card {
					&__title /* Heading */ {
						&-icon {}
					}
				}
			`,
			fixed: `
				.card {
					&__title /* Heading */ {}
					&__title-icon {}
				}
			`,
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
	],
});

testRule({
	description: 'Diagnostics without autofix',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Leaves an interpolated selector list intact',
			code: `
				.card,
				.panel {
					$b: #{&};

					#{$b}__title {
						&-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 6, column: 3,
				endLine: 6, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps a parent list when only one branch has a matching suggestion',
			code: `
				.card {
					&__title,
					&:hover {
						&-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 4, column: 3,
				endLine: 4, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps the suffix before the following declaration',
			code: `
				.card {
					&__title {
						&-icon {}
						color: red;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps a declaration in the scope of its Sass variable',
			code: `
				.card {
					&__title {
						$tone: red;

						&-icon {
							color: $tone;
						}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 5, column: 3,
				endLine: 5, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Leaves a mixed selector list intact',
			code: `
				.card {
					&__title {
						&-icon, .help {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps the context of a nested suffix',
			code: `
				.card {
					&__title {
						.theme &-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 10,
				endLine: 3, endColumn: 16,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps both parent references in a nested selector',
			code: `
				.card {
					&__title {
						&-icon & {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Keeps the suffix inside the intervening media query',
			code: `
				.card {
					&__title {
						@media screen {
							&-icon {}
						}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 4, column: 4,
				endLine: 4, endColumn: 10,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Leaves an @at-root selector intact',
			code: `
				.card {
					&__title {
						@at-root &-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 12,
				endLine: 3, endColumn: 18,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Leaves a @nest selector intact',
			code: `
				.card {
					&__title {
						@nest &-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 9,
				endLine: 3, endColumn: 15,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Leaves a resolved interpolation intact',
			code: `
				.card {
					&__title {
						#{&}-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 12,
				message: messages.element('#{&}-icon', '&__title-icon'),
			}],
		},
		{
			description: 'Avoids creating another split name when the outer move is unsafe',
			code: `
				.card {
					&__title {
						&-text {
							&-icon {}
						}
						color: red;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [
				{
					line: 3, column: 3,
					endLine: 3, endColumn: 9,
					message: messages.element('&-text', '&__title-text'),
				},
				{
					line: 4, column: 4,
					endLine: 4, endColumn: 10,
					message: messages.element('&-icon', '&__title-text-icon'),
				},
			],
		},
	],
});

testRule({
	description: 'Custom separators',
	config: [true, {
		autofix: { enabled: true },
		separators: { modifier: '_', modifierValue: '_' },
	}],
	reject: [{
		description: 'Joins successive suffixes using the authored modifier separator',
		code: `
			.card {
				&_is {
					&-in {
						&-stock {
							color: green;
						}
					}
				}
			}
		`,
		fixed: `
			.card {
				&_is {}
				&_is-in {}
				&_is-in-stock {
					color: green;
				}
			}
		`,
		warnings: [
			{
				line: 3, column: 3,
				endLine: 3, endColumn: 7,
				message: messages.modifierName('&-in', '&_is-in'),
			},
			{
				line: 4, column: 4,
				endLine: 4, endColumn: 11,
				message: messages.modifierName('&-stock', '&_is-in-stock'),
			},
		],
	}],
});

testRule({
	description: 'Stylelint disable comments',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Honors disable-next-line for the suffix',
			code: `
				.card {
					&__title {
						/* stylelint-disable-next-line @morev/bem/no-chained-entities */
						&-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [],
		},
		{
			description: 'Preserves a line directive for another rule outside the parent',
			code: `
				/* stylelint-disable-next-line selector-class-pattern */
				.card {
					&-list {
						color: red;
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 2,
				endLine: 3, endColumn: 8,
				message: messages.block('&-list', '.card-list'),
			}],
		},
		{
			description: 'Keeps both rules inside an unrelated disabled range',
			code: `
				/* stylelint-disable color-named */
				.card {
					&-list {
						color: red;
					}
				}
				/* stylelint-enable color-named */
			`,
			fixed: `
				/* stylelint-disable color-named */
				.card {}
				.card-list {
					color: red;
				}
				/* stylelint-enable color-named */
			`,
			warnings: [{
				line: 3, column: 2,
				endLine: 3, endColumn: 8,
				message: messages.block('&-list', '.card-list'),
			}],
		},
	],
});

testRule({
	description: 'Indented Sass',
	config: [true, { autofix: { enabled: true } }],
	codeFilename: 'card.sass',
	customSyntax: 'postcss-sass',
	reject: [{
		description: 'Only fixes SCSS',
		code: `
			.card
			  &__title
			    &-icon
			      color: blue
		`,
		fixed: { unchanged: true },
		warnings: [{
			line: 3, column: 5,
			endLine: 3, endColumn: 11,
			message: messages.element('&-icon', '&__title-icon'),
		}],
	}],
});

for (const { description, config } of [
	{ description: 'Autofix is off by default', config: [true] },
	{
		description: 'Removing empty parents requires explicit opt-in',
		config: [true, { autofix: { removeEmptyParents: true } }],
	},
	{
		description: 'Stylelint disableFix takes precedence',
		config: [true, { autofix: { enabled: true }, disableFix: true }],
	},
]) {
	testRule({
		description,
		config,
		reject: [{
			description: 'Keeps reporting a fixable suffix',
			code: `
				.card {
					&__title {
						&-icon {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				line: 3, column: 3,
				endLine: 3, endColumn: 9,
				message: messages.element('&-icon', '&__title-icon'),
			}],
		}],
	});
}
