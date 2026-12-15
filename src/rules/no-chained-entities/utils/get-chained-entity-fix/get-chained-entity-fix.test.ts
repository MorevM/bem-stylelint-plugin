import { stripIndent } from '@morev/utils';
import postcssScss from 'postcss-scss';
import { getChainedEntityFix } from './get-chained-entity-fix.ts';
import type { Rule } from 'postcss';

describe(getChainedEntityFix, () => {
	it('Moves the whole subtree with its comments and preserves line endings', () => {
		const code = stripIndent(`
			.card {
				&__title {
					color: red;

					&-icon {
						// Inherit the title color
						fill: currentColor;
						&:hover {
							opacity: 0.8;
						}
					}
				}
				&__footer {}
			}
		`).replaceAll('\n', '\r\n');
		const root = postcssScss.parse(code);
		const block = root.first as Rule;
		const title = block.first as Rule;
		const node = title.last as Rule;
		const fix = getChainedEntityFix([{ node, actual: '&-icon', expected: '&__title-icon' }], []);

		expect(root.toString(postcssScss)).toBe(code);

		fix?.();

		expect(node.parent).toBe(block);
		expect(root.toString(postcssScss)).toBe(stripIndent(`
			.card {
				&__title {
					color: red;
				}

				&__title-icon {
					// Inherit the title color
					fill: currentColor;
					&:hover {
						opacity: 0.8;
					}
				}
				&__footer {}
			}
		`).replaceAll('\n', '\r\n'));
	});

	it('Joins each parent branch once and keeps its original spacing', () => {
		const root = postcssScss.parse(`
			.card {
				&__title,
				&__heading {
					&-icon {
						color: red;
					}
				}
			}
		`);
		const block = root.first as Rule;
		const node = (block.first as Rule).last as Rule;
		const fix = getChainedEntityFix([
			{ node, actual: '&-icon', expected: '&__title-icon' },
			{ node, actual: '&-icon', expected: '&__heading-icon' },
		], []);

		fix?.();
		fix?.();

		expect(root.toString(postcssScss)).toBe(`
			.card {
				&__title,
				&__heading {}
				&__title-icon,
				&__heading-icon {
					color: red;
				}
			}
		`);
	});

	it.each([
		{
			description: 'Leaves a selector list with an unmatched branch intact',
			code: `
				.card {
					&__title,
					&:hover {
						&-icon {}
					}
				}
			`,
		},
		{
			description: 'Leaves an unresolved block reference intact',
			code: `
				.card {
					#{$b}__title {
						&-icon {}
					}
				}
			`,
		},
		{
			description: 'Keeps a variable reference in the scope of its import',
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
		},
		{
			description: 'Keeps a leading comment with the suffix',
			code: `
				.card {
					&__title {
						/* Icon */
						&-icon {}
					}
				}
			`,
		},
		{
			description: 'Keeps a Stylelint directive in the selector header',
			code: `
				.card {
					&__title {
						&-icon /* stylelint-disable color-named */ {}
					}
				}
			`,
		},
		{
			description: 'Keeps a trailing comment on the same line as the parent',
			code: `
				.card {
					&__title {
						&-icon {}
					} /* Title */
				}
			`,
		},
		{
			description: 'Keeps a Stylelint directive inside the suffix',
			code: `
				.card {
					&__title {
						&-icon {
							/* stylelint-disable color-named */
						}
					}
				}
			`,
		},
	])('$description', ({ code }) => {
		const root = postcssScss.parse(stripIndent(code));
		const title = (root.first as Rule).first as Rule;
		const node = title.last as Rule;

		expect(getChainedEntityFix([{ node, actual: '&-icon', expected: '&__title-icon' }], [])).toBeUndefined();
	});
});
