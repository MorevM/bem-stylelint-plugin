import { DEFAULT_SEPARATORS } from '#modules/bem';
import { parseSelectors } from '#modules/selectors';
import { resolveNestingTarget } from './resolve-nesting-target.ts';

const resolve = (selector: string) => {
	const [nodes] = parseSelectors(selector);
	return resolveNestingTarget(nodes, { separators: DEFAULT_SEPARATORS });
};

describe(resolveNestingTarget, () => {
	it.each([
		'.card.modal__body--wide',
		'.card.card__title',
		'.card--theme_dark.card--wide',
		'.card--theme_dark.card--the',
		'.card__title.card__title-text--wide',
	])('Rejects competing classes in %s', (selector) => {
		expect(resolve(selector).status).toBe('unknown');
	});

	it('Recognizes the full modifier chain in any order', () => {
		const target = resolve('.card__title--theme_dark.card__title.card__title--theme');
		assert(target.status === 'resolved');

		expect(target.entity.bemSelector).toBe('.card__title--theme_dark');
		expect([...target.ancestorEntitySelectors]).toStrictEqual(['.card__title', '.card__title--theme']);
	});
});
