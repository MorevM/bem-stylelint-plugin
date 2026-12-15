import { stripIndent } from '@morev/utils';
import postcssScss from 'postcss-scss';
import { DEFAULT_SEPARATORS } from '#modules/bem';
import { getGroupedEntityFix } from './get-grouped-entity-fix.ts';
import type { Rule } from 'postcss';

const options = { separators: DEFAULT_SEPARATORS, isScss: true, isDisabled: () => false };
const title = new Map([['&__title', '.card__title']]);
const titleAndLabel = new Map([...title, ['&__label', '.card__label']]);

describe(getGroupedEntityFix, () => {
	it('Splits a strict group without moving declarations past another rule', () => {
		const root = postcssScss.parse(stripIndent(`
			.card__label,
			.badge {
				color: navy;
			}

			.muted {
				color: teal;
			}
		`));
		const standaloneSelectors = new Set(['.muted']);
		const selectors = new Map([['.card__label', '.card__label'], ['.badge', '.badge']]);
		const fix = getGroupedEntityFix(root.first as Rule, selectors, {
			...options, isScss: false, standaloneSelectors,
		});

		fix?.();

		expect(root.toString()).toBe(stripIndent(`
			.card__label {
				color: navy;
			}

			.badge {
				color: navy;
			}

			.muted {
				color: teal;
			}
		`));
		expect(standaloneSelectors).toStrictEqual(new Set(['.muted', '.card__label', '.badge']));
	});

	it('Defers the move and preserves line endings, branch spacing and declaration order', () => {
		const code = stripIndent(`
			.card {
				&__title, &__caption,
				&__label {
					color: navy;
					font-weight: 700;
				}

				&__title {
					color: teal;
				}
			}
		`).replaceAll('\n', '\r\n');
		const root = postcssScss.parse(code);
		const group = (root.first as Rule).first as Rule;
		const fix = getGroupedEntityFix(group, title, options);

		expect(root.toString()).toBe(code);

		fix?.();
		fix?.();

		expect(root.toString()).toBe(stripIndent(`
			.card {
				&__caption,
				&__label {
					color: navy;
					font-weight: 700;
				}

				&__title {
					color: navy;
					font-weight: 700;
					color: teal;
				}
			}
		`).replaceAll('\n', '\r\n'));
	});

	it('Keeps the first rule indentation when both branches move to later siblings', () => {
		const root = postcssScss.parse(stripIndent(`
			.card {
				&__title, &__label {
					color: teal;
				}

				&__title {}

				&__label {}
			}
		`));
		const group = (root.first as Rule).first as Rule;
		const fix = getGroupedEntityFix(group, titleAndLabel, options);

		fix?.();

		expect(root.toString()).toBe(stripIndent(`
			.card {
				&__title {
					color: teal;
				}

				&__label {
					color: teal;
				}
			}
		`));
	});

	it.each(['&__item, &__link', '&__#{$name}', '&__item:hover', '.item'])(
		'Keeps the group when an intermediate parent is %s',
		(selector) => {
			const root = postcssScss.parse(`
				.card {
					${selector} {
						&--active, &--pinned {
							color: navy;
						}
					}
				}
			`);
			const item = (root.first as Rule).first as Rule;
			const selectors = new Map([['&--active', '.card__item--active'], ['&--pinned', '.card__item--pinned']]);
			const fix = getGroupedEntityFix(item.first as Rule, selectors, {
				...options, standaloneSelectors: new Set(),
			});

			expect(fix).toBeUndefined();
		},
	);

	it('Skips the entire group when one repeated branch has no exact destination', () => {
		const root = postcssScss.parse(`
			.card__title, .card__label {
				font-weight: 700;
			}
			.card__title {
				color: teal;
			}
			.card__label:hover {
				color: navy;
			}
		`);
		const selectors = new Map([['.card__title', '.card__title'], ['.card__label', '.card__label']]);
		const fix = getGroupedEntityFix(root.first as Rule, selectors, options);

		expect(fix).toBeUndefined();
	});

	it.each([
		['a foreign class', '.panel__other'],
		['a modifier of the same element', '&__title--active'],
		['a compound selector', '&__label.muted'],
		['a nested selector', '&__label &__title'],
		['an unresolved selector', '&__#{$name}'],
	])('Does not cross %s', (description, selector) => {
		const root = postcssScss.parse(`
			.card {
				&__title, &__label {
					color: teal;
				}
				${selector} {
					color: navy;
				}
				&__title {
					font-weight: 700;
				}
			}
		`);
		const group = (root.first as Rule).first as Rule;

		expect(getGroupedEntityFix(group, title, options)).toBeUndefined();
		expect(getGroupedEntityFix(group, titleAndLabel, {
			...options, standaloneSelectors: new Set(['.card__title']),
		})).toBeUndefined();
	});

	it.each([
		['a parent reference', 'content: "#{&}";'],
		['a Sass function', 'opacity: random();'],
		['a mixin', '@include heading;'],
		['a local binding', '$ink: navy;'],
		['a comment', '/* Shared heading */'],
	])('Keeps %s in the original group', (description, content) => {
		const root = postcssScss.parse(`
			.card {
				&__title, &__label {
					${content}
					color: teal;
				}
				&__title {
					color: navy;
				}
			}
		`);
		const group = (root.first as Rule).first as Rule;

		expect(getGroupedEntityFix(group, title, options)).toBeUndefined();
		expect(getGroupedEntityFix(group, titleAndLabel, {
			...options, standaloneSelectors: new Set(),
		})).toBeUndefined();
	});
});
