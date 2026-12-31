import { stripIndent } from '@morev/utils';
import { compileStringAsync } from 'sass-embedded';
import stylelint from 'stylelint';
import { defineRules } from '../../../create-define-rules/index.ts';
import rule from '../no-detached-entities.ts';

const { ruleName } = rule;
const testRule = createTestRule({ ruleName, customSyntax: 'postcss-scss' });
const testCssRule = createTestRule({ ruleName });

testRule({
	description: 'Keeps autofix off by default',
	config: true,
	reject: [{
		code: `
			.search {
				&__input:focus-visible {
					outline: 2px solid navy;
				}
			}
		`,
		fixed: { unchanged: true },
		warnings: [{
			message: `Expected ":focus-visible" to be nested inside "&__input". (${ruleName})`,
			line: 2, column: 10, endLine: 2, endColumn: 24,
		}],
	}],
});

testRule({
	description: 'Keeps warnings in source order when disableFix prevents a move to a later parent',
	config: [true, { autofix: { enabled: true }, disableFix: true }],
	reject: [{
		code: `
			.tabs {
				&__tab:focus {}
				&__panel[hidden] {}
				&__tab {}
			}
		`,
		fixed: { unchanged: true },
		warnings: [
			{
				message: `Expected ":focus" to be nested inside "&__tab" (line 4). (${ruleName})`,
				line: 2, column: 8, endLine: 2, endColumn: 14,
			},
			{
				message: `Expected "[hidden]" to be nested inside "&__panel". (${ruleName})`,
				line: 3, column: 10, endLine: 3, endColumn: 18,
			},
		],
	}],
});

testRule({
	description: 'Wraps a local extension in place',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Keeps the condition and declarations together',
			code: `
				.base-image {
					&--preloader:not(.is-loaded) {
						background-image: url("preloader.svg");
					}
				}
			`,
			warnings: [{
				message: `Expected ":not(.is-loaded)" to be nested inside "&--preloader". (${ruleName})`,
				line: 2, column: 14, endLine: 2, endColumn: 30,
			}],
			fixed: `
				.base-image {
					&--preloader {
						&:not(.is-loaded) {
							background-image: url("preloader.svg");
						}
					}
				}
			`,
		},
		{
			description: 'Groups consecutive conditions in source order and preserves blank lines',
			code: `
				.card {
					&__title:hover {}
					&__title:focus {}

					&__title:active {}
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__title". (${ruleName})`,
					line: 2, column: 10, endLine: 2, endColumn: 16,
				},
				{
					message: `Expected ":focus" to be nested inside "&__title". (${ruleName})`,
					line: 3, column: 10, endLine: 3, endColumn: 16,
				},
				{
					message: `Expected ":active" to be nested inside "&__title". (${ruleName})`,
					line: 5, column: 10, endLine: 5, endColumn: 17,
				},
			],
			fixed: `
				.card {
					&__title {
						&:hover {}
						&:focus {}

						&:active {}
					}
				}
			`,
		},
		{
			description: 'Keeps a later condition after a Sass variable reassignment',
			code: `
				.nav {
					$color: navy;
					&__link:hover {
						color: $color;
					}
					$color: teal;
					&__link:focus {
						color: $color;
					}
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__link". (${ruleName})`,
					line: 3, column: 9, endLine: 3, endColumn: 15,
				},
				{
					message: `Expected ":focus" to be nested inside "&__link". (${ruleName})`,
					line: 7, column: 9, endLine: 7, endColumn: 15,
				},
			],
			fixed: {
				code: `
					.nav {
						$color: navy;
						&__link {
							&:hover {
								color: $color;
							}
						}
						$color: teal;
						&__link:focus {
							color: $color;
						}
					}
				`,
				warnings: [{
					message: `Expected ":focus" to be nested inside "&__link" (line 3). (${ruleName})`,
					line: 9, column: 9, endLine: 9, endColumn: 15,
				}],
			},
		},
	],
});

testRule({
	description: 'Reuses an existing parent in the same scope',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Appends states to an earlier element across a different element of the same block',
			code: `
				.card {
					&__title {
						color: navy;
					}
					&__caption {
						color: gray;
					}
					&__title:hover {
						color: teal;
					}
					&__title:focus {
						color: blue;
					}
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__title" (line 2). (${ruleName})`,
					line: 8, column: 10, endLine: 8, endColumn: 16,
				},
				{
					message: `Expected ":focus" to be nested inside "&__title" (line 2). (${ruleName})`,
					line: 11, column: 10, endLine: 11, endColumn: 16,
				},
			],
			fixed: `
				.card {
					&__title {
						color: navy;
						&:hover {
							color: teal;
						}
						&:focus {
							color: blue;
						}
					}
					&__caption {
						color: gray;
					}
				}
			`,
		},
		{
			description: 'Prepends conditions in source order without moving the later parent',
			code: `
				.invoice {
					&__total[hidden] {}
					&__total:empty {}
					&__line {}
					&__total {}
				}
			`,
			warnings: [
				{
					message: `Expected "[hidden]" to be nested inside "&__total" (line 5). (${ruleName})`,
					line: 2, column: 10, endLine: 2, endColumn: 18,
				},
				{
					message: `Expected ":empty" to be nested inside "&__total" (line 5). (${ruleName})`,
					line: 3, column: 10, endLine: 3, endColumn: 16,
				},
			],
			fixed: `
				.invoice {
					&__line {}
					&__total {
						&[hidden] {}
						&:empty {}
					}
				}
			`,
		},
		{
			description: 'Avoids crossing elements that Sass can extend with the same selector',
			code: `
				.article {
					&__heading {}
					&__intro { color: gray; }
					&__heading:hover { color: navy; }
				}
				.featured {
					@extend .article__heading;
					@extend .article__intro;
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__heading" (line 2). (${ruleName})`,
				line: 4, column: 12, endLine: 4, endColumn: 18,
			}],
			fixed: { unchanged: true },
		},
		{
			description: 'Leaves a condition outside a parent that shadows its Sass binding',
			code: `
				$accent: navy;
				.badge {
					&__icon {
						$accent: teal;
					}
					&__icon:hover {
						fill: $accent;
					}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__icon" (line 3). (${ruleName})`,
				line: 6, column: 9, endLine: 6, endColumn: 15,
			}],
			fixed: { unchanged: true },
		},
	],
});

testRule({
	description: 'Leaves uncertain extensions for manual review',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Preserves different conditions, nested parent references and at-rule boundaries',
			code: `
				.gallery {
					&__image:hover, &__caption:focus {}
					&--visible:not(&--hidden) {}
					@media screen {
						&--zoom:focus {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__image". (${ruleName})`,
					line: 2, column: 10, endLine: 2, endColumn: 16,
				},
				{
					message: `Expected ":focus" to be nested inside "&__caption". (${ruleName})`,
					line: 2, column: 28, endLine: 2, endColumn: 34,
				},
				{
					message: `Expected ":not(.gallery--hidden)" to be nested inside "&--visible". (${ruleName})`,
					line: 3, column: 12, endLine: 3, endColumn: 27,
				},
				{
					message: `Expected ":focus" to be nested inside "&--zoom". (${ruleName})`,
					line: 5, column: 10, endLine: 5, endColumn: 16,
				},
			],
		},
	],
});

testRule({
	description: 'Resolves missing levels together',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Expands a static path alongside an interpolated selector',
			code: `
				.menu {
					$name: link;
					&__#{$name}[aria-current] {}
					&__item--active:focus {}
				}
			`,
			fixed: {
				code: `
					.menu {
						$name: link;
						&__#{$name}[aria-current] {}
						&__item {
							&--active {
								&:focus {}
							}
						}
					}
				`,
				warnings: [{
					message: `Expected "[aria-current]" to be nested inside "&__link". (${ruleName})`,
					line: 3, column: 13, endLine: 3, endColumn: 27,
				}],
			},
			warnings: [
				{
					message: `Expected "[aria-current]" to be nested inside "&__link". (${ruleName})`,
					line: 3, column: 13, endLine: 3, endColumn: 27,
				},
				{
					message: `Expected nesting: "&__item" → "&--active" → "&:focus". (${ruleName})`,
					line: 4, column: 2, endLine: 4, endColumn: 23,
				},
			],
		},
		{
			description: 'Groups two modifier values that become structural in the same fix',
			code: `
				.button {
					&--theme_dark:disabled {}
					&--theme_light:disabled {}
				}
			`,
			fixed: `
				.button {
					&--theme {
						&_dark {
							&:disabled {}
						}
						&_light {
							&:disabled {}
						}
					}
				}
			`,
			warnings: [
				{
					message: `Expected ":disabled" to be nested inside "&--theme_dark". (${ruleName})`,
					line: 2, column: 15, endLine: 2, endColumn: 24,
				},
				{
					message: `Expected ":disabled" to be nested inside "&--theme_light". (${ruleName})`,
					line: 3, column: 16, endLine: 3, endColumn: 25,
				},
			],
		},
		{
			description: 'Appends a missing modifier inside an existing element',
			code: `
				.card {
					&__title {
						color: navy;
					}
					&__caption {}
					&__title--large:hover {
						color: red;
					}
				}
			`,
			warnings: [{
				message: `Expected nesting: "&__title" (line 2) → "&--large" → "&:hover". (${ruleName})`,
				line: 6, column: 2, endLine: 6, endColumn: 23,
			}],
			fixed: `
				.card {
					&__title {
						color: navy;
						&--large {
							&:hover {
								color: red;
							}
						}
					}
					&__caption {}
				}
			`,
		},
		{
			description: 'Prepends states to a later nested modifier in source order',
			code: `
				.nav {
					&__link--active:hover {}
					&__link--active:focus {}
					&__logo {}
					&__link {
						&--active {
							color: navy;
						}
					}
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside "&__link--active" (line 6). (${ruleName})`,
					line: 2, column: 17, endLine: 2, endColumn: 23,
				},
				{
					message: `Expected ":focus" to be nested inside "&__link--active" (line 6). (${ruleName})`,
					line: 3, column: 17, endLine: 3, endColumn: 23,
				},
			],
			fixed: `
				.nav {
					&__logo {}
					&__link {
						&--active {
							&:hover {}
							&:focus {}
							color: navy;
						}
					}
				}
			`,
		},
		{
			description: 'Creates the element, modifier name and both value wrappers in one pass',
			code: `
				.form {
					&__field--size_l:focus {}
					&__field--size_s:disabled {}
				}
			`,
			warnings: [
				{
					message: `Expected nesting: "&__field" → "&--size_l" → "&:focus". (${ruleName})`,
					line: 2, column: 2, endLine: 2, endColumn: 24,
				},
				{
					message: `Expected nesting: "&__field" → "&--size_s" → "&:disabled". (${ruleName})`,
					line: 3, column: 2, endLine: 3, endColumn: 27,
				},
			],
			fixed: `
				.form {
					&__field {
						&--size {
							&_l {
								&:focus {}
							}
							&_s {
								&:disabled {}
							}
						}
					}
				}
			`,
		},
	],
});

testRule({
	description: 'Preserves the cascade and existing owner requirements',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Stops before moving across a declaration inside an existing element',
			code: `
				.card {
					&__title {
						&--large {}
						color: gray;
					}
					&__title--large:hover {}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: `Expected ":hover" to be nested inside "&__title--large" (line 3). (${ruleName})`,
				line: 6, column: 17, endLine: 6, endColumn: 23,
			}],
		},
		{
			description: 'Avoids activating an owner requirement inside a media query',
			code: `
				.badge {
					&--tone::before {}
					@media screen {
						&--tone_dark {}
					}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: `Expected "::before" to be nested inside "&--tone". (${ruleName})`,
				line: 2, column: 9, endLine: 2, endColumn: 17,
			}],
		},
		{
			description: 'Preserves line directives for this rule and for other rules',
			code: `
				.dialog {
					/* stylelint-disable-next-line @morev/bem/no-detached-entities */
					&__close:focus-visible {}
					/* stylelint-disable-next-line selector-max-specificity */
					&--modal[open] {}
				}
			`,
			fixed: { unchanged: true },
			warnings: [{
				message: `Expected "[open]" to be nested inside "&--modal". (${ruleName})`,
				line: 5, column: 10, endLine: 5, endColumn: 16,
			}],
		},
	],
});

testRule({
	description: 'Accounts for an element created by another condition under exists',
	config: [true, {
		autofix: { enabled: true },
		nesting: { elementModifier: [{ parent: 'element', when: 'exists' }, 'block'] },
	}],
	reject: [{
		code: `
			.card {
				&__title--large:focus {}
				&__title:focus {}
			}
		`,
		warnings: [
			{
				message: `Expected ":focus" to be nested inside "&__title--large". (${ruleName})`,
				line: 2, column: 17, endLine: 2, endColumn: 23,
			},
			{
				message: `Expected ":focus" to be nested inside "&__title". (${ruleName})`,
				line: 3, column: 10, endLine: 3, endColumn: 16,
			},
		],
		fixed: `
			.card {
				&__title {
					&--large {
						&:focus {}
					}
					&:focus {}
				}
			}
		`,
	}],
});

testRule({
	description: 'Creates a shared parent only when both values can enter it',
	config: [true, {
		autofix: { enabled: true },
		nesting: { blockModifierValue: [{ parent: 'blockModifier', when: 'shared' }, 'block'] },
	}],
	reject: [
		{
			description: 'Groups adjacent values before evaluating the fallback',
			code: `
				.alert {
					&--tone_info:empty {}
					&--tone_error:empty {}
				}
			`,
			warnings: [
				{
					message: `Expected ":empty" to be nested inside "&--tone_info". (${ruleName})`,
					line: 2, column: 14, endLine: 2, endColumn: 20,
				},
				{
					message: `Expected ":empty" to be nested inside "&--tone_error". (${ruleName})`,
					line: 3, column: 15, endLine: 3, endColumn: 21,
				},
			],
			fixed: `
				.alert {
					&--tone {
						&_info {
							&:empty {}
						}
						&_error {
							&:empty {}
						}
					}
				}
			`,
		},
		{
			description: 'Avoids creating a group with one value when a utility blocks the other',
			code: `
				.button {
					&--theme_dark:disabled {}
					.muted {}
					&--theme_light:focus {}
				}
			`,
			fixed: { unchanged: true },
			warnings: [
				{
					message: `Expected ":disabled" to be nested inside "&--theme_dark". (${ruleName})`,
					line: 2, column: 15, endLine: 2, endColumn: 24,
				},
				{
					message: `Expected ":focus" to be nested inside "&--theme_light". (${ruleName})`,
					line: 4, column: 16, endLine: 4, endColumn: 22,
				},
			],
		},
	],
});

testCssRule({
	description: 'Nests native CSS conditions inside the full class name',
	config: [true, { autofix: { enabled: true } }],
	reject: [
		{
			description: 'Wraps a pseudo-element at the start of the stylesheet',
			code: `
				.breadcrumbs__item::before {
					content: "/";
				}
			`,
			fixed: `
				.breadcrumbs__item {
					&::before {
						content: "/";
					}
				}
			`,
			warnings: [{
				message: `Expected "::before" to be nested inside ".breadcrumbs__item". (${ruleName})`,
				line: 1, column: 19, endLine: 1, endColumn: 27,
			}],
		},
		{
			description: 'Shares one complete modifier class across a state and an attribute',
			code: `
				.card__title--active:hover {
				  color: navy;
				}
				.card__title--active[hidden] {
				  display: none;
				}
			`,
			fixed: `
				.card__title--active {
				  &:hover {
				    color: navy;
				  }
				  &[hidden] {
				    display: none;
				  }
				}
			`,
			warnings: [
				{
					message: `Expected ":hover" to be nested inside ".card__title--active". (${ruleName})`,
					line: 1, column: 21, endLine: 1, endColumn: 27,
				},
				{
					message: `Expected "[hidden]" to be nested inside ".card__title--active". (${ruleName})`,
					line: 4, column: 21, endLine: 4, endColumn: 29,
				},
			],
		},
		{
			description: 'Reuses a later owner across another element and preserves source order',
			code: `
				.nav__link:focus {}
				.nav__link:hover {}
				.nav__icon {}
				.nav__link {
					color: navy;
				}
			`,
			fixed: `
				.nav__icon {}
				.nav__link {
					&:focus {}
					&:hover {}
					color: navy;
				}
			`,
			warnings: [
				{
					message: `Expected ":focus" to be nested inside ".nav__link" (line 4). (${ruleName})`,
					line: 1, column: 11, endLine: 1, endColumn: 17,
				},
				{
					message: `Expected ":hover" to be nested inside ".nav__link" (line 4). (${ruleName})`,
					line: 2, column: 11, endLine: 2, endColumn: 17,
				},
			],
		},
		{
			description: 'Keeps a condition in its media query when the class also exists outside it',
			code: `
				.badge {}
				@media print {
					.badge:hover {}
				}
			`,
			fixed: `
				.badge {}
				@media print {
					.badge {
						&:hover {}
					}
				}
			`,
			warnings: [{
				message: `Expected ":hover" to be nested inside ".badge" (line 1). (${ruleName})`,
				line: 3, column: 8, endLine: 3, endColumn: 14,
			}],
		},
		{
			description: 'Reports the new owner location without moving a state across a utility',
			code: `
				.modal[open] {
					color: blue;
				}
				.muted {}
				.modal:hover {}
			`,
			fixed: {
				code: `
					.modal {
						&[open] {
							color: blue;
						}
					}
					.muted {}
					.modal:hover {}
				`,
				warnings: [{
					message: `Expected ":hover" to be nested inside ".modal" (line 1). (${ruleName})`,
					line: 7, column: 7, endLine: 7, endColumn: 13,
				}],
			},
			warnings: [
				{
					message: `Expected "[open]" to be nested inside ".modal". (${ruleName})`,
					line: 1, column: 7, endLine: 1, endColumn: 13,
				},
				{
					message: `Expected ":hover" to be nested inside ".modal". (${ruleName})`,
					line: 5, column: 7, endLine: 5, endColumn: 13,
				},
			],
		},
		{
			description: 'Nests a shared condition and leaves the type-qualified selector unchanged',
			code: `
				button.btn:hover {}
				.gallery__slide:hover, .gallery__caption:hover {
					color: navy;
				}
			`,
			fixed: {
				code: `
					button.btn:hover {}
					.gallery__slide, .gallery__caption {
						&:hover {
							color: navy;
						}
					}
				`,
				warnings: [{
					message: `Expected "button.btn:hover" to be nested inside ".btn". (${ruleName})`,
					line: 1, column: 1, endLine: 1, endColumn: 17,
				}],
			},
			warnings: [
				{
					message: `Expected "button.btn:hover" to be nested inside ".btn". (${ruleName})`,
					line: 1, column: 1, endLine: 1, endColumn: 17,
				},
				{
					message: `Expected ":hover" to be nested inside ".gallery__slide". (${ruleName})`,
					line: 2, column: 16, endLine: 2, endColumn: 22,
				},
				{
					message: `Expected ":hover" to be nested inside ".gallery__caption". (${ruleName})`,
					line: 2, column: 41, endLine: 2, endColumn: 47,
				},
			],
		},
		{
			description: 'Keeps line breaks and commas inside functional pseudo-classes',
			code: `
				.gallery__slide:is(:hover, :focus),
				.gallery__caption:is(:hover, :focus) {
					color: navy;
				}
			`,
			fixed: `
				.gallery__slide,
				.gallery__caption {
					&:is(:hover, :focus) {
						color: navy;
					}
				}
			`,
			warnings: [
				{
					message: `Expected ":is(:hover, :focus)" to be nested inside ".gallery__slide". (${ruleName})`,
					line: 1, column: 16, endLine: 1, endColumn: 35,
				},
				{
					message: `Expected ":is(:hover, :focus)" to be nested inside ".gallery__caption". (${ruleName})`,
					line: 2, column: 18, endLine: 2, endColumn: 37,
				},
			],
		},
		{
			description: 'Avoids changing specificity when one branch has a type selector',
			code: `
				.card__label:hover, button.card__btn:hover {}
			`,
			fixed: { unchanged: true },
			warnings: [
				{
					message: `Expected ":hover" to be nested inside ".card__label". (${ruleName})`,
					line: 1, column: 13, endLine: 1, endColumn: 19,
				},
				{
					message: `Expected "button.card__btn:hover" to be nested inside ".card__btn". (${ruleName})`,
					line: 1, column: 21, endLine: 1, endColumn: 43,
				},
			],
		},
	],
});

testCssRule({
	description: 'Leaves the whole list unchanged when one element is ignored',
	config: [true, { autofix: { enabled: true }, ignore: ['.tabs__close'] }],
	reject: [{
		code: `
			.tabs__item:focus, .tabs__close:focus {}
		`,
		fixed: { unchanged: true },
		warnings: [{
			message: `Expected ":focus" to be nested inside ".tabs__item". (${ruleName})`,
			line: 1, column: 12, endLine: 1, endColumn: 18,
		}],
	}],
});

testRule({
	description: 'Keeps the shared SCSS condition under a single group of elements',
	config: [true, { autofix: { enabled: true } }],
	extraRules: { '@morev/bem/no-grouped-entities': true },
	reject: [{
		code: `
			.gallery {
				&__image:hover, &__caption:hover {
					opacity: 0.8;
				}
			}
		`,
		fixed: `
			.gallery {
				&__image, &__caption {
					&:hover {
						opacity: 0.8;
					}
				}
			}
		`,
		warnings: [
			{
				message: `Expected ":hover" to be nested inside "&__image". (${ruleName})`,
				line: 2, column: 10, endLine: 2, endColumn: 16,
			},
			{
				message: `Expected ":hover" to be nested inside "&__caption". (${ruleName})`,
				line: 2, column: 28, endLine: 2, endColumn: 34,
			},
		],
	}],
});

describe('SCSS autofix with defineRules', () => {
	it('Preserves compiled CSS and reports the existing owner at its new line', async () => {
		const source = stripIndent(`
			.card {
				$accent: navy;
				&--compact { color: gray; }
				// Highlight only the active title.
				&__title[hidden]:not(.is-loading)::before {
					/* Keep the fallback first. */
					color: black;
					color: $accent;
				}
				&__title:focus-visible {
					outline-color: $accent;
				}
				$accent: teal;
				&__label:hover { color: $accent; }
				.muted { color: gray; }
				&__label { color: blue; }
				&__link:hover { color: red; }
				&__link { color: navy; }
				&__link:focus { color: $accent; }
				&__icon--size_s:hover { width: 12px; }
				&__icon--size_l:hover { width: 24px; }
			}
		`);
		const config = {
			plugins: [stylelint.createPlugin(ruleName, rule)],
			customSyntax: 'postcss-scss',
			rules: defineRules({
				'@morev/bem/no-detached-entities': [true, { autofix: { enabled: true } }],
			}),
		};
		const fixed = await stylelint.lint({ code: source, config, fix: true });

		expect(fixed.code).toContain('&__title {');
		expect(fixed.code).toContain('&--size {');
		expect(fixed.code).toContain('// Highlight only the active title.');
		expect(fixed.results[0].warnings).toMatchObject([{
			text: `Expected ":hover" to be nested inside "&__label" (line 18). (${ruleName})`,
			line: 16, column: 10, endLine: 16, endColumn: 16,
		}]);

		const [original, compiled] = await Promise.all([compileStringAsync(source), compileStringAsync(fixed.code!)]);

		expect(compiled.css).toBe(original.css);

		const fresh = await stylelint.lint({ code: fixed.code, config });
		const repeated = await stylelint.lint({ code: fixed.code, config, fix: true });

		expect(fixed.results[0].warnings).toStrictEqual(fresh.results[0].warnings);
		expect(repeated.code).toBe(fixed.code);
		expect(repeated.results[0].warnings).toStrictEqual(fresh.results[0].warnings);
	});
});
