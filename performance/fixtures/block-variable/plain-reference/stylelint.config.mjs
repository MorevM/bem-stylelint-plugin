export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	customSyntax: 'postcss-scss',
	rules: {
		'@morev/bem/block-variable': [true, {
			name: 'component', interpolation: 'never', firstChild: true, replaceBlockName: true,
			messages: { invalidVariableValue: (value, allowed) => `Use ${allowed.join(' or ')} instead of ${value}.` },
		}],
	},
};
