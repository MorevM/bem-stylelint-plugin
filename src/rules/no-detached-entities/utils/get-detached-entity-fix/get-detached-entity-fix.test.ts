import { stripIndent } from '@morev/utils';
import postcssScss from 'postcss-scss';
import { DEFAULT_SEPARATORS } from '#modules/bem';
import { getDetachedEntityFix } from './get-detached-entity-fix.ts';
import type { Rule } from 'postcss';

describe(getDetachedEntityFix, () => {
	it('Preserves CRLF, blank lines and comments when indenting a nested modifier', () => {
		const code = stripIndent(`
			.card {
			  &__title {
			    color: navy;

			    &--active:hover {
			      // Keep the focus outline.
			      color: teal;
			    }
			  }
			}
		`).replaceAll('\n', '\r\n');
		const root = postcssScss.parse(code);
		const element = (root.first as Rule).first as Rule;
		const branches = [{ selector: '.card__title--active', index: 9, endIndex: 15 }];
		const fix = getDetachedEntityFix(element.last as Rule, branches, '.card__title', [])?.({
			path: ['.card__title--active'],
			reserved: new Set(),
			separators: DEFAULT_SEPARATORS,
			direction: -1,
			hasExtend: false,
		});

		expect(root.toString(postcssScss)).toBe(code);

		fix?.();

		expect(root.toString(postcssScss)).toBe(stripIndent(`
			.card {
			  &__title {
			    color: navy;

			    &--active {
			      &:hover {
			        // Keep the focus outline.
			        color: teal;
			      }
			    }
			  }
			}
		`).replaceAll('\n', '\r\n'));
	});

	it.each([
		'&--compact { color: gray; }',
		'/* Focus styles */',
		'/* stylelint-disable-next-line color-named */',
	])('Stops grouping at %s', (boundary) => {
		const root = postcssScss.parse(stripIndent(`
			.button {
				&--primary:hover {}
				${boundary}
				&--primary:focus {}
			}
		`));
		const block = root.first as Rule;
		const options = {
			path: ['.button--primary'],
			reserved: new Set<string>(),
			separators: DEFAULT_SEPARATORS,
			direction: -1,
			hasExtend: false,
		} as const;
		const branches = [{ selector: '.button--primary', index: 10, endIndex: 16 }];
		getDetachedEntityFix(block.first as Rule, branches, '.button', [])?.(options)?.();

		const plan = getDetachedEntityFix(block.last as Rule, branches, '.button', []);

		expect((block.first as Rule).selector).toBe('&--primary');
		expect(plan?.(options)).toBeUndefined();
	});

	it('Rejects a second parent reference before planning any wrappers', () => {
		const root = postcssScss.parse(stripIndent(`
			.alert {
				&--visible:hover {}
				&--visible:not(&--muted) {}
			}
		`));
		const block = root.first as Rule;
		const branches = [{ selector: '.alert--visible', index: 10, endIndex: 25 }];

		expect(getDetachedEntityFix(block.last as Rule, branches, '.alert', [])).toBeUndefined();
	});

	it('Leaves header comments, local bindings and directive scopes intact', () => {
		const root = postcssScss.parse(stripIndent(`
			.card {
				&__title:hover /* state */ {}
				&__title:hover {
					$color: teal;
					color: $color;
				}
				&__title:hover {
					/* stylelint-disable-next-line color-named */
					color: teal;
				}
			}
		`));
		const branches = [{ selector: '.card__title', index: 8, endIndex: 14 }];
		for (const node of (root.first as Rule).nodes) {
			expect(getDetachedEntityFix(node as Rule, branches, '.card', [])).toBeUndefined();
		}
	});
});
