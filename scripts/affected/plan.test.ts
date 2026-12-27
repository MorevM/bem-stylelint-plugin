import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { plan } from './plan.ts';
import type { SelectableWorkload } from './types.ts';

describe('Affected tests and rules', () => {
	let directory: string;
	let baseRoot: string;
	let headRoot: string;
	const helper = 'src/modules/shared/format.ts';
	const card = 'src/rules/card/card.ts';
	const integration = 'src/rules/menu/integration.test.ts';
	const workloads: SelectableWorkload[] = ['card', 'menu'].map((rule) => ({ rule, id: `${rule}/lint`, files: [] }));
	const select = (paths: string[], isExplicit = false) => plan({
		baseRoot: isExplicit ? undefined : baseRoot, headRoot, paths, workloads, before: workloads,
	}, isExplicit);

	function write(file: string, text: string, root = headRoot) {
		const path = join(root, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
	}

	function writeManifest(fields: Record<string, unknown>, root = headRoot) {
		const imports = { '#rules': './src/rules/index.ts', '#shared': './src/modules/shared/index.ts' };
		write('package.json', JSON.stringify({ type: 'module', imports, ...fields }), root);
	}

	beforeEach(() => {
		directory = mkdtempSync(join(tmpdir(), 'affected-'));
		headRoot = join(directory, 'head');
		baseRoot = join(directory, 'base');
		writeManifest({ scripts: { build: 'tsdown' } });
		write('tsconfig.json', JSON.stringify({
			compilerOptions: { module: 'NodeNext', allowImportingTsExtensions: true, noEmit: true },
		}));
		write('src/index.ts', "export * from './rules/index.ts';");
		write('src/rules/index.ts', [
			"export { default as card } from './card/card.ts';",
			"export { default as menu } from './menu/menu.ts';",
		].join('\n'));
		write(helper, "export const format = () => 'ok';");
		write('src/modules/shared/format.test.ts', "import { format } from './format.ts';");
		write('src/modules/shared/types.ts', 'export type Label = string;');
		write('src/modules/shared/index.ts', "export * from './format.ts'; export type * from './types.ts';");
		write(card, "import { format, type Label } from '#shared'; export default (): Label => format();");
		write('src/rules/card/card.test.ts', "import { card } from '#rules';");
		write('src/rules/menu/menu.ts', "export default () => 'menu';");
		write('src/rules/menu/menu.test.ts', "import { menu } from '#rules';");
		write(integration, "import { menu, card as other } from '#rules';");
		cpSync(headRoot, baseRoot, { recursive: true });
	});

	afterEach(() => {
		rmSync(directory, { recursive: true, force: true });
	});

	it('Finds named consumers, their tests and cross-rule imports for a clean file', async () => {
		const result = await select([helper], true);

		expect(result.rules).toStrictEqual({ card: [helper] });
		expect(result.tests).toStrictEqual(['src/modules/shared/format.test.ts', 'src/rules/card/card.test.ts', integration]);
		expect(result.scenarios).toStrictEqual(['card/lint']);
	});

	it('Uses the same runtime selection for a real change', async () => {
		write(helper, "export const format = () => 'changed';");
		const result = await select([helper]);

		expect(result.rules).toStrictEqual({ card: [helper] });
		expect(result.scenarios).toStrictEqual(['card/lint']);
	});

	it('Checks types and dependent tests even when the emitted JavaScript stays unchanged', async () => {
		const path = 'src/modules/shared/types.ts';
		write(path, 'export type Label = string | number;');
		const result = await select([path]);

		expect(result.rules).toStrictEqual({ card: [path] });
		expect(result.tests).toStrictEqual(['src/rules/card/card.test.ts', integration]);
		expect(result.typecheck).toBe(true);
		expect(result.scenarios).toStrictEqual([]);
	});

	it('Runs an edited test by itself and skips a documentation-only change', async () => {
		const testOnly = await select([integration]);
		const docsOnly = await select(['README.md']);

		expect(testOnly.tests).toStrictEqual([integration]);
		expect(docsOnly.tests).toStrictEqual([]);
	});

	it('Ignores metadata and auxiliary scripts without hiding a concurrent rule edit', async () => {
		writeManifest({
			description: 'Example',
			scripts: { 'build': 'tsdown', 'affected': 'node inspect.ts', 'fixtures:check': 'node check.ts' },
		});
		const manifest = await select(['package.json']);

		expect(manifest).toMatchObject({ rules: {}, tests: [], scenarios: [], typecheck: false, package: false });

		write(card, "export default () => 'edited';");
		const combined = await select(['package.json', card]);

		expect(combined.rules).toStrictEqual({ card: [card] });
		expect(combined.tests).toStrictEqual(['src/rules/card/card.test.ts', integration]);
		expect(combined.scenarios).toStrictEqual(['card/lint']);
	});

	it('Keeps a full performance run independent of source and test selection', async () => {
		write(helper, "export const format = () => 'changed';");
		const runner = 'performance/lib/measure.ts';
		const result = await select([runner, helper]);

		expect(result.rules).toStrictEqual({ card: [helper] });
		expect(result.tests).not.toContain('src/rules/menu/menu.test.ts');
		expect(result.scenarios).toStrictEqual(['card/lint', 'menu/lint']);
		expect(result.reasons.scenarios).toStrictEqual([runner]);
		expect(result.reasons.typecheck).toStrictEqual([runner]);
		expect(result.reasons.tests).toStrictEqual([]);
	});

	it('Checks types in the affected scripts without selecting all rules', async () => {
		const result = await select(['scripts/affected/plan.ts']);

		expect(result.rules).toStrictEqual({});
		expect(result).toMatchObject({ typecheck: true, tests: [], scenarios: [] });
	});

	it('Checks packaging and types independently of rule behavior', async () => {
		writeManifest({ scripts: { build: 'rollup' } });
		const build = await select(['package.json']);

		expect(build).toMatchObject({ tests: [], scenarios: [], typecheck: false, package: true });
		expect(build.reasons.package).toStrictEqual(['package.json.scripts.build']);

		writeManifest({ scripts: { build: 'tsdown' }, exports: './dist/index.js' });
		const entry = await select(['package.json']);

		expect(entry).toMatchObject({ tests: [], scenarios: [], typecheck: true, package: true });
		expect(entry.reasons.package).toStrictEqual(['package.json.exports']);
	});

	it.each(['exports', 'imports'] as const)('Detects a change in conditional %s priority', async (field) => {
		const conditions = { node: './node.js', default: './index.js' };
		const entry = field === 'exports' ? '.' : '#rules';
		writeManifest({ [field]: { [entry]: conditions } }, baseRoot);
		writeManifest({ [field]: { [entry]: { default: './index.js', node: './node.js' } } });
		const result = await select(['package.json']);

		expect(result.reasons.package).toStrictEqual([`package.json.${field}`]);
		expect(result.tests).toHaveLength(field === 'exports' ? 0 : 4);
	});

	it('Explains a conservative selection when the manifest cannot be compared', async () => {
		const result = await select(['package.json'], true);

		expect(result.tests).toHaveLength(4);
		expect(result.reasons.tests).toStrictEqual(['package.json (no comparison base)']);
	});

	it('Distinguishes test tools from unrelated development dependencies', async () => {
		writeManifest({
			scripts: { build: 'tsdown' }, devDependencies: { vitest: '5', cspell: '10' },
		});
		const result = await select(['package.json']);

		expect(result.tests).toHaveLength(4);
		expect(result.reasons.tests).toStrictEqual(['package.json.devDependencies.vitest']);
		expect(result.rules).toStrictEqual({});
		expect(result.scenarios).toStrictEqual([]);
	});

	it.each(['dependencies', 'peerDependencies', 'unknown'] as const)('Uses full coverage for changes to %s', async (key) => {
		writeManifest({ scripts: { build: 'tsdown' }, [key]: { example: '1' } });
		const result = await select(['package.json']);

		expect(Object.keys(result.rules)).toStrictEqual(['card', 'menu']);
		expect(result.tests).toHaveLength(4);
		expect(result.scenarios).toHaveLength(2);
		expect(result.reasons.rules).toStrictEqual([`package.json.${key}`]);
	});

	it('Falls back to the full suite when runtime dependencies cannot be resolved', async () => {
		write(card, 'export default (path) => import(path);');
		const result = await select([card]);

		expect(result.reasons.rules).toStrictEqual([`dynamic runtime dependency in ${card}`]);
		expect(result.tests).toHaveLength(4);
		expect(result.scenarios).toStrictEqual(['card/lint', 'menu/lint']);
	});
});
