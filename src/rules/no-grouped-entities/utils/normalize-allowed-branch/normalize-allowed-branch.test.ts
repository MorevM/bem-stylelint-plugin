import { normalizeAllowedBranch } from './normalize-allowed-branch.ts';

describe(normalizeAllowedBranch, () => {
	it('Serializes simple local selectors', () => {
		expect(normalizeAllowedBranch('&')).toBe('["",[]]');
		expect(normalizeAllowedBranch('&__link')).toBe('["__link",[]]');
		expect(normalizeAllowedBranch('&--active')).toBe('["--active",[]]');
		expect(normalizeAllowedBranch('&:hover')).toBe('["",[":hover"]]');
		expect(normalizeAllowedBranch('&[aria-expanded]')).toBe('["",["[aria-expanded]"]]');
		expect(normalizeAllowedBranch('&::before')).toBe('["",["::before"]]');
	});

	it('Serializes the modifier and sorted conditions into a branch key', () => {
		expect(normalizeAllowedBranch('&--current[aria-current]:hover')).toBe('["--current",[":hover","[aria-current]"]]');
	});

	it('Normalizes conditions independently of their order and keeps the modifier', () => {
		const branch = normalizeAllowedBranch('&--current:hover[aria-current]');

		expect(branch).toBeDefined();

		// Swapping `:hover` and `[aria-current]` keeps the same key.
		expect(branch).toBe(normalizeAllowedBranch('&--current[aria-current]:hover'));

		// Changing `--current` to `--active` changes the key.
		expect(branch).not.toBe(normalizeAllowedBranch('&--active[aria-current]:hover'));
	});

	it('Rejects selectors without a single local BEM anchor', () => {
		expect(normalizeAllowedBranch('.nav-link:hover')).toBeUndefined();
		expect(normalizeAllowedBranch('& > .child')).toBeUndefined();
		expect(normalizeAllowedBranch('&:hover, &--active')).toBeUndefined();
		expect(normalizeAllowedBranch('&:is(&)')).toBeUndefined();
	});
});
