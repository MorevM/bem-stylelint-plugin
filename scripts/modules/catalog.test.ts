import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { modules } from './catalog.ts';

describe('Shared module catalog', () => {
	let root: string;

	function write(path: string, source: string) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), source);
	}

	beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), 'module-catalog-'));
		write('tsconfig.json', JSON.stringify({ compilerOptions: { module: 'NodeNext' } }));
		write('package.json', JSON.stringify({
			type: 'module', imports: { '#modules/example': './src/modules/example/index.ts' },
		}));
		write('src/modules/example/index.ts', "export { read as parse, type Options } from './read.ts';");
		write('src/modules/example/read.ts', [
			'export type Options = { input: string };',
			'/** Reads a selector.\n * @param input Source text.\n */',
			'export const read = (options: Options) => options.input.trim();',
			'export const internal = 42;',
		].join('\n'));
		write('src/modules/example/read.test.ts', "import { read } from './read.ts';\nread({ input: '' });");
		write('src/modules/other/index.ts', 'export const parse = () => 1;');
		write('src/forward.ts', "export { parse as extract } from '#modules/example';");
		write('src/alias.test.ts', "import { extract } from './forward.ts';\nextract({ input: '' });");
		write('src/consumer.ts', [
			"import { parse as renamed } from '#modules/example';",
			"import * as helpers from '#modules/example';",
			"renamed({ input: '' });",
			"helpers.parse({ input: '' });",
			'const parse = () => 2;',
			'parse();',
		].join('\n'));
	});

	afterAll(() => rmSync(root, { recursive: true, force: true }));

	it('Lists public values and types by module', () => {
		expect(modules(root, ['list', 'example'])).toBe('#modules/example\n  Options\n  parse — Reads a selector.');
	});

	it('Ranks distinct words by match count and then by matches in the export name', () => {
		const result = modules(root, ['search', 'PARSE', 'source', 'selector source', 'options', 'missing']);

		expect(result.split('\n')).toStrictEqual([
			'example/parse — Reads a selector.', 'example/Options', 'other/parse',
		]);
	});

	it('Prefers a name match over a description match', () => {
		expect(modules(root, ['search', 'selector', 'options']).split('\n')).toStrictEqual([
			'example/Options', 'example/parse — Reads a selector.',
		]);
	});

	it('Disambiguates exports and shows the original signature, types and tests', () => {
		expect(() => modules(root, ['show', 'parse'])).toThrow('example/parse, other/parse');

		const output = modules(root, ['show', 'example/parse']);

		expect(output).toContain('src/modules/example/read.ts:5');
		expect(output).toContain('src/modules/example/read.test.ts');
		expect(output).toContain('src/alias.test.ts');
		expect(output).toContain('@param input Source text.');
		expect(output).toContain('parse: (options: Options) => string');
		expect(output).toContain('type Options = { input: string }');
	});

	it('Finds direct, renamed and namespace references without matching shadowed names', () => {
		expect(modules(root, ['usages', 'example/parse']).split('\n').sort()).toStrictEqual([
			'src/alias.test.ts:2', 'src/consumer.ts:3', 'src/consumer.ts:4', 'src/modules/example/read.test.ts:2',
		]);
	});
});
