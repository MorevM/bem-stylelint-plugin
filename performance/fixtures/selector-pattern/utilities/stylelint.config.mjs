export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	rules: {
		'@morev/bem/selector-pattern': [true, {
			utilityClasses: ['is-*', 'visually-hidden', /^js-/u],
			patterns: {
				block: 'PASCAL_CASE',
				utility: ['is-active', 'visually-hidden', /^js-[a-z]+$/u],
			},
			messages: {
				utility: (name, fullSelector, patterns) => {
					const allowed = patterns.map(({ source }) => source).join(', ');
					return `Unexpected utility ${name} in ${fullSelector}. Allowed patterns are ${allowed}.`;
				},
			},
		}],
	},
};
