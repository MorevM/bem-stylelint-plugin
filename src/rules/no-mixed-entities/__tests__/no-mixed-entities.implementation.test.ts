import rule from '../no-mixed-entities.ts';

const { ruleName, messages } = rule;
const testCss = createTestRule({ ruleName });
const testScss = createTestRule({ ruleName, customSyntax: 'postcss-scss' });

testCss({
	description: 'Direct BEM classes on each DOM node',
	config: true,
	accept: [
		{
			description: 'Counts the same block or element once regardless of modifier order',
			code: `
				.card.card {}
				.card.card--wide {}
				.card__title.card__title--large {}
				.card--wide.card--theme_dark {}
				.card--theme_dark.card--wide {}
			`,
		},
		{
			description: 'Keeps combinators and pseudo-class arguments separate',
			code: `
				.card .modal {}
				.card > .modal {}
				.card:has(.modal) {}
				.card:not(.modal) {}
				.card:is(.modal, .dialog):where(.active) {}
			`,
		},
	],
	reject: [
		{
			description: 'Reports each compound and selector list branch independently',
			code: `
				.card.modal > .card.card__title,
				.card__title.card__icon--muted:hover {}
			`,
			warnings: [
				{
					message: messages.mixed(['.card', '.modal']),
					line: 1, column: 1, endLine: 1, endColumn: 12,
				},
				{
					message: messages.mixed(['.card', '.card__title']),
					line: 1, column: 15, endLine: 1, endColumn: 32,
				},
				{
					message: messages.mixed(['.card__title', '.card__icon--muted']),
					line: 2, column: 1, endLine: 2, endColumn: 31,
				},
			],
		},
		{
			description: 'Names one class per base in source order',
			code: `
				.card--wide.modal--wide {}
				.modal--wide.card--wide {}
				.card.modal.card.card--wide.badge {}
			`,
			warnings: [
				{
					message: messages.mixed(['.card--wide', '.modal--wide']),
					line: 1, column: 1, endLine: 1, endColumn: 24,
				},
				{
					message: messages.mixed(['.modal--wide', '.card--wide']),
					line: 2, column: 1, endLine: 2, endColumn: 24,
				},
				{
					message: `Unexpected combination of different BEM entities ".card", ".modal" and ".badge". (${ruleName})`,
					line: 3, column: 1, endLine: 3, endColumn: 34,
				},
			],
		},
		{
			description: 'Reports one authored condition across parent expansions and ignores inherited conflicts',
			code: `
				.card, .dialog {
					&.modal {
						&:hover {}
						&.modal--wide {}
						.child {}
						&.badge {}
					}
				}
			`,
			warnings: [
				{
					message: messages.mixed(['.card', '.modal']),
					line: 2, column: 2, endLine: 2, endColumn: 9,
				},
				{
					message: messages.mixed(['.card', '.modal', '.badge']),
					line: 6, column: 3, endLine: 6, endColumn: 10,
				},
			],
		},
	],
});

testScss({
	description: 'Authored SCSS ranges',
	config: true,
	accept: [{
		description: 'Leaves dynamic interpolation undecided',
		code: `
			.card {
				&.#{$component} {}
				&.modal__#{$element} {}
			}
		`,
	}],
	reject: [
		{
			description: 'Maps a static interpolation to the written branch',
			code: `
				.card {
					$b: #{&};

					&:hover, &#{$b}__title {}
				}
			`,
			warnings: [{
				message: messages.mixed(['.card', '.card__title']),
				line: 4, column: 11, endLine: 4, endColumn: 24,
			}],
		},
		{
			description: 'Distinguishes an element suffix from a modifier of the inherited base',
			code: `
				.card.modal {
					&--wide {}
					&__body {}
				}
			`,
			warnings: [
				{
					message: messages.mixed(['.card', '.modal']),
					line: 1, column: 1, endLine: 1, endColumn: 12,
				},
				{
					message: messages.mixed(['.card', '.modal__body']),
					line: 3, column: 2, endLine: 3, endColumn: 9,
				},
			],
		},
	],
});
