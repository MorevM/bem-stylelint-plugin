import { isAllowedGroup } from './is-allowed-group.ts';

describe(isAllowedGroup, () => {
	const hover = JSON.stringify(['', [':hover']]);
	const currentModifier = JSON.stringify(['--current', []]);
	const activeModifier = JSON.stringify(['--active', []]);

	it('Matches either alternative in an unordered exact set', () => {
		const groups = [{ equals: [hover, [currentModifier, activeModifier]] }];

		expect(isAllowedGroup(groups, new Set([hover, currentModifier]))).toBe(true);
		expect(isAllowedGroup(groups, new Set([activeModifier, hover]))).toBe(true);
		expect(isAllowedGroup(groups, new Set([hover, currentModifier, activeModifier]))).toBe(false);
	});

	it('Applies maxSize to the total number of distinct branches in an inclusive set', () => {
		const groups = [{ includes: [hover, currentModifier], maxSize: 3 }];
		const disabledModifier = JSON.stringify(['--disabled', []]);
		const oversized = new Set([hover, currentModifier, activeModifier, disabledModifier]);

		expect(isAllowedGroup(groups, new Set([hover, currentModifier, activeModifier]))).toBe(true);
		expect(isAllowedGroup(groups, oversized)).toBe(false);
	});

	it('Requires an element branch when matching across BEM bases within one block', () => {
		expect(isAllowedGroup(
			[{ includes: ['["",[":hover"]]', '["--current",[]]'] }],
			new Set(['["",[":hover"]]', '["--current",[]]', '["__current",[]]']),
			new Set(['["__current",[]]']),
		)).toBe(false);

		expect(isAllowedGroup(
			[{ includes: ['["",[":hover"]]', ['["__current",[]]', '["__link",[]]']] }],
			new Set(['["",[":hover"]]', '["--current",[]]', '["__current",[]]']),
			new Set(['["__current",[]]']),
		)).toBe(true);
	});

	it('Assigns a distinct branch to each requirement when alternatives overlap', () => {
		const groups = [{ equals: [[hover, currentModifier], hover] }];

		expect(isAllowedGroup(groups, new Set([hover, currentModifier]))).toBe(true);
		expect(isAllowedGroup(groups, new Set([hover, activeModifier]))).toBe(false);
	});
});
