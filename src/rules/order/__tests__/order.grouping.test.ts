import rule from '../order.ts';

const { ruleName, messages } = rule;
const testRule = createTestRule({ ruleName });

testRule({
	description: 'Category ordering in a global stylesheet',
	config: [true, {
		grouping: false,
		order: [],
		categories: {
			'declarations': ['display', 'color'],
			'custom-properties': { sort: { by: 'name' } },
		},
	}],
	reject: [{
		description: 'Sorts each category in its own slots and keeps root selectors and media in place',
		code: `
			.link { color: red; --b: 1; display: inline; --a: 2; }
			@media print {}
			.muted {}
			.link:hover {}
		`,
		fixed: `
			.link { display: inline; --a: 2; color: red; --b: 1; }
			@media print {}
			.muted {}
			.link:hover {}
		`,
		warnings: [
			{ message: messages.expectedBefore('display', 'color') },
			{ message: messages.expectedBefore('--a', '--b') },
		],
	}],
});

testRule({
	description: 'Explicit structural order for individual rules',
	config: [true, {
		grouping: false,
		order: [],
		root: { order: ['group:states', 'rules', 'css:media'] },
		groups: { states: [{ type: 'rule', relativeSelector: '&:hover' }] },
	}],
	reject: [{
		description: 'Preserves the order of hover rules with and without a base and places media last',
		code: `
			.link {}
			@media print {}
			.muted:hover {}
			.muted {}
			.button:hover {}
			.link:hover {}
		`,
		fixed: `
			.muted:hover {}
			.button:hover {}
			.link:hover {}
			.link {}
			.muted {}
			@media print {}
		`,
		warnings: [
			{ message: messages.expectedAfter('.link', '.link:hover') },
			{ message: messages.expectedAfter('.muted', '.link:hover') },
			{ message: messages.expectedAfter('@media print', '.link:hover') },
		],
	}],
});

testRule({
	description: 'Sorting individual rules matched by selector',
	config: [true, { grouping: false, order: [{ type: 'rule', sort: { by: 'name' } }] }],
	reject: [{
		description: 'Compares a state and a base rule in the same matcher',
		code: '.muted {} .link:hover {}',
		fixed: '.link:hover {} .muted {}',
		warnings: [{ message: messages.expectedBefore('.link:hover', '.muted') }],
	}],
});

testRule({
	description: 'Category ordering at the root',
	config: [true, {
		grouping: false,
		root: { order: [] },
		categories: { 'bem:elements': ['.card__text', '.card__icon'] },
	}],
	reject: [{
		description: 'Matches individual BEM elements across an unranked media query',
		code: '.card__icon {} @media print {} .card__text {}',
		fixed: '.card__text {} @media print {} .card__icon {}',
		warnings: [{ message: messages.expectedBefore('.card__text', '.card__icon') }],
	}],
});

testRule({
	description: 'BEM grouping with an empty structural order',
	config: [true, { grouping: 'bem', order: [], categories: { declarations: ['display', 'color'] } }],
	reject: [{
		description: 'Keeps families together while sorting their configured declarations',
		code: '.link { color: red; display: inline; } .muted {} .link:hover {}',
		fixed: '.link { display: inline; color: red; } .link:hover {} .muted {}',
		warnings: [
			{ message: messages.expectedBefore('display', 'color') },
			{ message: messages.expectedBefore('.link:hover', '.muted') },
		],
	}],
});
