import rule from '../no-detached-entities.ts';

const { ruleName } = rule;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const testCssRule = createTestRule({ ruleName });

testRule({
	description: 'Ownership of compound selectors',
	config: [true, { autofix: { enabled: true } }],
	accept: [
		{
			description: 'Keeps a second component from taking over the lexical parent',
			code: `
				.order-modal {
					&.modal-base__panel--wide {
						max-width: 720px;

						&:hover {}
					}
				}
			`,
		},
		{
			description: 'Allows independent modifier conditions in either order',
			code: `
				.card {
					$b: #{&};

					&--wide {
						&#{$b}--theme_dark {}
					}

					&--theme_dark {
						&#{$b}--wide {}
					}
				}
			`,
		},
		{
			description: 'Does not require a second wrapper for the inherited modifier',
			code: `
				.card {
					&--wide {
						&.card {}
						&.card--wide {}
					}
				}
			`,
		},
		{
			description: 'Skips an ambiguous lexical owner even when the child has a unique target',
			code: `
				.card.modal__body--wide {
					@at-root .card__title:hover {}
				}
			`,
		},
	],
});

testCssRule({
	description: 'Does not extract a competing BEM class as a local condition',
	config: [true, { autofix: { enabled: true } }],
	accept: [{
		code: `
			.modal__body--wide.card {}
			.card__title.card__icon--muted:hover {}
			.card--theme_dark.card--wide {}
		`,
	}],
});
