import { hasDistinctMatches } from './has-distinct-matches.ts';

describe(hasDistinctMatches, () => {
	it('Reassigns earlier choices to satisfy a more restrictive requirement', () => {
		expect(hasDistinctMatches([[':hover', ':focus'], [':hover']])).toBe(true);
	});

	it('Rejects requirements competing for too few distinct candidates', () => {
		expect(hasDistinctMatches([[':hover', ':focus'], [':hover'], [':focus']])).toBe(false);
	});

	it('Only assigns candidates present in the input', () => {
		const choices = [[':focus-visible', ':focus'], [':hover']];

		expect(hasDistinctMatches(choices, new Set([':focus', ':hover']))).toBe(true);
		expect(hasDistinctMatches(choices, new Set([':active', ':hover']))).toBe(false);
	});
});
