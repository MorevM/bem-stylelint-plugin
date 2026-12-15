import { combine, defineConfiguration, defineIgnores } from '@morev/eslint-config';

export default combine([
	defineIgnores(),
	defineConfiguration('javascript', {
		overrides: {
			'import-x/extensions': ['warn', 'always', {
				ignorePackages: true,
				checkTypeImports: true,
				pathGroupOverrides: [{ pattern: '#*/**', action: 'ignore' }],
			}],
		},
	}),
	defineConfiguration('browser', { files: ['docs/.vitepress/components/**/*.vue'] }),
	defineConfiguration('node', {
		overrides: {
			'n/file-extension-in-import': ['warn', 'always'],
		},
	}),
	defineConfiguration('json'),
	defineConfiguration('markdown'),
	defineConfiguration('yaml'),
	defineConfiguration('html'),
	defineConfiguration('vitest', {
		overrides: {
			'vitest/require-hook': 'off',
		},
	}),
	defineConfiguration('vue', {
		typescript: true,
		version: 3,
		overrides: {
			// There is no i18n, English version only
			'vue/no-bare-strings-in-template': 'off',
		},
	}),
	defineConfiguration('typescript'),
	{
		rules: {
			// Conflicts with SASS variable declarations
			'unicorn/no-incorrect-template-string-interpolation': 'off',
		},
	},
]);
