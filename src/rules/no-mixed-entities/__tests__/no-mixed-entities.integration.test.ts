import rule from '../no-mixed-entities.ts';

const { ruleName } = rule;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const detachedRule = '@morev/bem/no-detached-entities';

testRule({
	description: 'Independent ownership and mixed entity checks',
	config: true,
	extraRules: { [detachedRule]: [true, { autofix: { enabled: true } }] },
	accept: [{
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
	}],
	reject: [{
		description: 'Leaves mixed entities intact and reports only their first authored combination',
		code: `
			.order-modal {
				&.modal-base__panel--wide {
					max-width: 720px;

					&:hover {
						opacity: 0.9;
					}

					&::before {
						content: '';
					}
				}
			}
		`,
		fixed: { unchanged: true },
		warnings: [{
			message: `Unexpected combination of different BEM entities ".order-modal" and ".modal-base__panel--wide". (${ruleName})`,
			line: 2, column: 2, endLine: 2, endColumn: 27,
		}],
	}],
});

const testDetached = createTestRule({ ruleName: detachedRule, customSyntax: 'postcss-scss' });

testDetached({
	description: 'Fixes genuine suffix extensions with both rules enabled',
	config: [true, { utilityClasses: ['is-*'], autofix: { enabled: true } }],
	extraRules: { '@morev/bem/no-mixed-entities': [true, { utilityClasses: ['is-*'] }] },
	reject: [{
		code: `
			.card {
				&--wide:hover {
					color: navy;
				}

				&__title.is-active {
					color: blue;
				}
			}
		`,
		fixed: `
			.card {
				&--wide {
					&:hover {
						color: navy;
					}
				}

				&__title {
					&.is-active {
						color: blue;
					}
				}
			}
		`,
		warnings: [
			{
				message: `Expected ":hover" to be nested inside "&--wide". (${detachedRule})`,
				line: 2, column: 9, endLine: 2, endColumn: 15,
			},
			{
				message: `Expected ".is-active" to be nested inside "&__title". (${detachedRule})`,
				line: 6, column: 10, endLine: 6, endColumn: 20,
			},
		],
	}],
});
