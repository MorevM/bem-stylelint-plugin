import { createNestingSuggestion } from './create-nesting-suggestion.ts';

describe(createNestingSuggestion, () => {
	it('Keeps the target relative to the block when two parents are allowed', () => {
		const parents = [
			{ selector: '.card__title', line: 2 },
			{ selector: '.card__title--theme', line: 3 },
		];

		expect(createNestingSuggestion('.card__title--theme_dark', parents, [], '.card')).toStrictEqual({
			target: '&__title--theme_dark',
			parents: [{ selector: '&__title', line: 2 }, { selector: '&__title--theme', line: 3 }],
			steps: [],
		});
	});

	it('Includes the final selector in the remaining path without changing the resolved path', () => {
		const block = { selector: '.card', line: 1 };
		const element = { selector: '.card__title' };
		const modifier = { selector: '.card__title--active' };
		const path = [block, element, modifier];

		const suggestion = createNestingSuggestion('.card__title--active:hover', [modifier], path, '.card');

		expect(suggestion).toStrictEqual({
			target: ':hover',
			parents: [{ selector: '&--active' }],
			steps: [{ selector: '&__title' }, { selector: '&--active' }, { selector: '&:hover' }],
		});
		expect(path.map((step) => step.selector)).toStrictEqual(['.card', '.card__title', '.card__title--active']);
	});
});
