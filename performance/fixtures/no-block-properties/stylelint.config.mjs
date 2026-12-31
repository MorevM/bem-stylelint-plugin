export default {
	plugins: ['@morev/bem-stylelint-plugin'],
	overrides: [{ files: ['**/*.scss'], customSyntax: 'postcss-scss' }],
	rules: {
		'@morev/bem/no-block-properties': [true, {
			presets: ['EXTERNAL_GEOMETRY', 'POSITIONING', 'STACKING'],
			customPresets: { STACKING: ['isolation', 'z-index'] },
			allowProperties: ['z-index'],
			disallowProperties: ['order'],
			ignoreBlocks: ['layout-*', /^vendor-/u],
			utilityClasses: ['is-*', 'visually-hidden'],
			separators: { modifier: '_' },
			perEntity: {
				block: { disallowProperties: ['flex'], allowProperties: ['order'] },
				modifier: { presets: ['CONTEXT_DEPENDENT'], allowProperties: ['isolation'], disallowProperties: ['display'] },
			},
			messages: {
				unexpected: (prop, selector, context, presetName = 'no preset') =>
					`Avoid ${prop} on ${context} ${selector} (${presetName}).`,
			},
		}],
	},
};
