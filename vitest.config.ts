import { configDefaults, defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
	test: {
		alias: {
			'@morev/bem-stylelint-plugin': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
		},
		exclude: [...configDefaults.exclude, 'dist/**', '.tmp/**'],
		watch: false,
		setupFiles: ['./vitest.setup.ts'],
		globals: true,
		reporters: ['verbose'],
		coverage: {
			enabled: false,
			provider: 'v8',
			exclude: ['./src/modules/test-utils/**'],
		},
	},
});
