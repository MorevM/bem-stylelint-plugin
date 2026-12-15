import { coversSelectorSet, matchesSelectorSet, prepareSelectorSet } from './matches-selector-set.ts';

describe(matchesSelectorSet, () => {
	it('Matches one normalized alternative in an exact set', () => {
		const matcher = { equals: [':hover', [':focus.foo', ':focus-visible.foo']] };

		expect(matchesSelectorSet(matcher, ['.foo:focus-visible', ':hover'])).toBe(true);
		expect(matchesSelectorSet(matcher, [':hover', '.foo:focus'])).toBe(true);
		expect(matchesSelectorSet(matcher, [':hover', '.foo:focus', '.foo:focus-visible'])).toBe(false);
	});

	it('Counts both alternatives when both appear in an inclusive set', () => {
		const includes = [':hover', [':focus-visible', ':focus']];
		const selectors = [':hover', ':focus', ':focus-visible'];

		expect(matchesSelectorSet({ includes }, selectors)).toBe(true);
		expect(matchesSelectorSet({ includes, size: 2 }, selectors)).toBe(false);
		expect(matchesSelectorSet({ includes, minSize: 3, maxSize: 3 }, selectors)).toBe(true);
		expect(matchesSelectorSet({ includes, minSize: 3 }, [':hover', ':focus'])).toBe(false);
		expect(matchesSelectorSet({ includes }, [':focus', ':focus-visible'])).toBe(false);
	});

	it('Requires distinct branches even when alternatives overlap', () => {
		const includes = [[':focus', ':focus-visible'], [':focus', ':hover']];

		expect(matchesSelectorSet({ includes }, [':focus', ':focus-visible'])).toBe(true);
		expect(matchesSelectorSet({ includes }, [':focus', ':active'])).toBe(false);
	});

	it('Matches exact sets regardless of order or formatting in the configured branches', () => {
		const selectors = [':focus-visible', ':hover'];

		expect(matchesSelectorSet({ equals: [':hover', ':focus-visible'] }, selectors)).toBe(true);
		expect(matchesSelectorSet({ equals: [':not( .disabled )'] }, [':not(.disabled)'])).toBe(true);
		expect(matchesSelectorSet({ equals: [':hover.foo', '.foo:focus'] }, ['.foo:focus', '.foo:hover'])).toBe(true);
	});

	it('Rejects exact sets with a different size or different branches', () => {
		const selectors = [':focus-visible', ':hover'];

		expect(matchesSelectorSet({ equals: [':hover'] }, selectors)).toBe(false);
		expect(matchesSelectorSet({ equals: [':hover', ':active'] }, selectors)).toBe(false);
		expect(matchesSelectorSet({ equals: ['.foo.foo:hover'] }, ['.foo:hover'])).toBe(false);
		expect(matchesSelectorSet({ equals: [':hover::before'] }, ['::before:hover'])).toBe(false);
	});

	it('Allows extra branches in inclusive sets when the requested size matches', () => {
		const selectors = [':focus-visible', ':hover'];

		expect(matchesSelectorSet({ includes: [':hover'] }, selectors)).toBe(true);
		expect(matchesSelectorSet({ includes: [':hover'], size: 2 }, selectors)).toBe(true);
		expect(matchesSelectorSet({ includes: [':hover.foo'], size: 2 }, ['.foo:hover', '.foo:focus'])).toBe(true);
	});

	it('Rejects inclusive sets when a required branch or the requested size does not match', () => {
		const selectors = [':focus-visible', ':hover'];

		expect(matchesSelectorSet({ includes: [':hover'], size: 3 }, selectors)).toBe(false);
		expect(matchesSelectorSet({ includes: [':active'] }, selectors)).toBe(false);
	});

	it('Applies independent lower and upper bounds alongside required branches', () => {
		const pair = [':focus-visible', ':hover'];

		expect(matchesSelectorSet({ minSize: 2 }, pair)).toBe(true);
		expect(matchesSelectorSet({ minSize: 3 }, pair)).toBe(false);
		expect(matchesSelectorSet({ maxSize: 1 }, [':hover'])).toBe(true);
		expect(matchesSelectorSet({ includes: [':hover'], maxSize: 2 }, pair)).toBe(true);
		expect(matchesSelectorSet({ includes: [':hover'], maxSize: 2 }, [...pair, ':active'])).toBe(false);
		expect(matchesSelectorSet({ includes: [':active'], maxSize: 2 }, pair)).toBe(false);
	});
});

describe(coversSelectorSet, () => {
	it('Requires every narrower alternative to satisfy the broader matcher', () => {
		const broad = prepareSelectorSet({ includes: [[':focus', ':focus-visible', ':hover']] });
		const narrow = prepareSelectorSet({ includes: [[':focus-visible', ':focus']] });
		const partial = prepareSelectorSet({ includes: [[':focus-visible', ':active']] });

		expect(coversSelectorSet(broad, narrow)).toBe(true);
		expect(coversSelectorSet(broad, partial)).toBe(false);
	});
});
