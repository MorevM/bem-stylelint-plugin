import { DEFAULT_SEPARATORS } from '#modules/bem';
import { createBemOptions } from './create-bem-options.ts';

describe(createBemOptions, () => {
	it('Keeps the default parsing path for an empty list', () => {
		expect(createBemOptions({ utilityClasses: [] })).toStrictEqual({ separators: DEFAULT_SEPARATORS });
	});

	it('Matches complete names independently of BEM separators and regexp state', () => {
		const { isUtilityClass, separators } = createBemOptions({
			separators: { modifier: '_' },
			utilityClasses: ['hidden', 'is-*', Object.freeze(/^js-/gu)],
		});
		// Repeat 'js-nav' to catch a global regexp carrying lastIndex over to the next check.
		const names = ['hidden', 'hidden--mobile', 'hidden__title', 'is-active__icon', 'js-nav', 'js-nav'];
		assert(isUtilityClass);

		expect(separators.modifier).toBe('_');
		expect(names.map((name) => isUtilityClass(name)))
			.toStrictEqual([true, false, false, true, true, true]);
	});
});
