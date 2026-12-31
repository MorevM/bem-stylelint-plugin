import { stripIndent } from '@morev/utils';
import postcssScss from 'postcss-scss';
import { DEFAULT_SEPARATORS } from '../../constants.ts';
import { findBemSibling } from './find-bem-sibling.ts';
import type { Rule } from 'postcss';

describe(findBemSibling, () => {
	it('Recognizes different elements with custom separators in either direction', () => {
		const root = postcssScss.parse(stripIndent(`
			.invoice {
				&-total {}
				&-line {}
				&-total:hover {}
				&-note {}
				&-total {}
			}
		`));
		const block = root.first as Rule;
		const source = block.nodes[2] as Rule;
		const options = { separators: { ...DEFAULT_SEPARATORS, element: '-' }, canVisit: () => true };
		const earlier = findBemSibling(source, '&-total', '.invoice', options);
		const later = findBemSibling(source, '&-total', '.invoice', options, 1);

		expect(earlier?.rule).toBe(block.first);
		expect(earlier?.shouldPrepend).toBe(false);
		expect(later?.rule).toBe(block.last);
		expect(later?.shouldPrepend).toBe(true);
	});

	it('Does not move declarations past a utility that resembles a different element', () => {
		const root = postcssScss.parse(stripIndent(`
			.invoice__total {}
			.invoice__muted {}
			.invoice__total:hover {}
		`));
		const result = findBemSibling(root.last as Rule, '.invoice__total', '', {
			separators: DEFAULT_SEPARATORS,
			isUtilityClass: (name) => name === 'invoice__muted',
			canVisit: () => true,
		});

		expect(result).toBeUndefined();
	});

	it.each(['.muted', '.panel__line', '.invoice__total--due', '.invoice__line .invoice__total'])(
		'Stops at %s because it can apply to the total',
		(selector) => {
			const root = postcssScss.parse(stripIndent(`
				.invoice__total {}
				${selector} {}
				.invoice__total:hover {}
			`));
			const result = findBemSibling(root.last as Rule, '.invoice__total', '', {
				separators: DEFAULT_SEPARATORS,
				canVisit: () => true,
			});

			expect(result).toBeUndefined();
		},
	);
});
