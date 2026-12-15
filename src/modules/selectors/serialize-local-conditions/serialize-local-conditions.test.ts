import { parseSelectors } from '#modules/selectors';
import { serializeLocalConditions } from './serialize-local-conditions.ts';

describe(serializeLocalConditions, () => {
	it('Sorts conditions while preserving duplicates and functional pseudo arguments', () => {
		const [nodes] = parseSelectors('[aria-expanded]:not(.disabled,.active):hover:hover');

		expect(serializeLocalConditions(nodes)).toStrictEqual([':hover', ':hover', ':not(.disabled,.active)', '[aria-expanded]']);
	});

	it('Sorts conditions separately on each side of a pseudo-element', () => {
		const [nodes] = parseSelectors('[data-state]:hover:before:focus:active');

		expect(serializeLocalConditions(nodes)).toStrictEqual([':hover', '[data-state]', '::before', ':active', ':focus']);
	});

	it('Keeps the type selector separate from the class name', () => {
		const [withType] = parseSelectors('a.are');
		const [classOnly] = parseSelectors('.area');

		expect(serializeLocalConditions(withType)).toStrictEqual(['a', '.are']);
		expect(serializeLocalConditions(classOnly)).toStrictEqual(['.area']);
	});

	it('Keeps the universal selector before other conditions', () => {
		const [nodes] = parseSelectors('*#item:hover');

		expect(serializeLocalConditions(nodes)).toStrictEqual(['*', '#item', ':hover']);
	});
});
