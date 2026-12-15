import { normalizeParameterWhitespace, normalizeSelectorWhitespace } from './normalize-pattern-whitespace.ts';

describe(normalizeSelectorWhitespace, () => {
	it('Keeps the space terminating a CSS escape separate from a descendant combinator', () => {
		expect(normalizeSelectorWhitespace('.a\\000061   b > c')).toBe('.a\\000061  b>c');
		expect(normalizeSelectorWhitespace('.a\\000061 b > c')).toBe('.a\\000061 b>c');
	});
});

describe(normalizeParameterWhitespace, () => {
	it('Preserves significant spaces in calculations, scope selectors, and escaped arguments', () => {
		expect(normalizeParameterWhitespace('( width >= calc(1px + 2px) )', 'media')).toBe('(width>=calc(1px + 2px))');
		expect(normalizeParameterWhitespace('(.a   :hover) to ( .b > div )', 'scope')).toBe('(.a :hover) to (.b>div)');
		expect(normalizeParameterWhitespace('theme(foo\\  bar,  blue)', 'include')).toBe('theme(foo\\  bar,blue)');
	});
});
