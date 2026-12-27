import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { compareRuleSources } from '../../scripts/affected/runtime.ts';
import { selectChanged, selectPullRequest } from './select.ts';
import type { SelectableWorkload } from '../../scripts/affected/types.ts';

function write(root: string, file: string, text: string) {
	mkdirSync(dirname(join(root, file)), { recursive: true });
	writeFileSync(join(root, file), text);
}

describe('Performance workload selection', () => {
	let directory: string;
	let baseRoot: string;
	let headRoot: string;
	const helpers = 'src/modules/shared';
	const workloads: SelectableWorkload[] = [
		{ id: 'card/lint', rule: 'card', files: ['performance/fixtures/card/example.css'] },
		{ id: 'menu/lint', rule: 'menu', files: ['performance/fixtures/menu/example.css'] },
		{ id: 'project/warm', rule: 'project', rules: ['@morev/bem/card'], files: [] },
	];

	const select = async (...paths: string[]) => {
		const reasons = await selectChanged({ baseRoot, headRoot, paths, workloads, before: workloads });
		return [...reasons.keys()];
	};

	beforeEach(() => {
		directory = mkdtempSync(join(tmpdir(), 'perf-select-'));
		baseRoot = join(directory, 'base');
		headRoot = join(directory, 'head');
		write(baseRoot, 'tsconfig.json', JSON.stringify({
			compilerOptions: { paths: { '#shared': ['./src/modules/shared/index.ts'] } },
		}));
		write(baseRoot, 'src/index.ts', "export * from './rules';");
		write(baseRoot, 'src/rules/index.ts', [
			"export { default as card } from './card/card';",
			"export { default as menu } from './menu/menu';",
		].join('\n'));
		for (const rule of ['card', 'menu']) {
			write(baseRoot, `src/rules/${rule}/${rule}.ts`, `export { ${rule} as default } from '#shared';`);
			write(baseRoot, `${helpers}/${rule}.ts`, `export const ${rule} = () => '${rule}';`);
		}
		write(baseRoot, `${helpers}/index.ts`, "export * from './card';\nexport * from './menu';");
		cpSync(baseRoot, headRoot, { recursive: true });
	});

	afterEach(() => rmSync(directory, { recursive: true, force: true }));

	it('Always measures the project in PRs and limits individual scenarios to changed runtime code', () => {
		const rows = [...workloads, { id: 'menu/fix', rule: 'menu' }, { id: 'project/cli', rule: 'project' }];
		const sources = { card: 'unchanged', menu: 'unchanged' } as const;

		expect([...selectPullRequest(rows, sources).keys()]).toStrictEqual(['project/warm', 'project/cli']);
		expect([...selectPullRequest(rows, { ...sources, menu: 'changed' }).keys()])
			.toStrictEqual(['menu/lint', 'project/warm', 'menu/fix', 'project/cli']);
	});

	it('Compares package imports and explicit extensions with older tsconfig aliases', async () => {
		write(headRoot, 'tsconfig.json', '{}');
		write(headRoot, 'package.json', JSON.stringify({ imports: { '#shared': './src/modules/shared/index.ts' } }));
		write(headRoot, 'src/rules/index.ts', [
			"export { default as card } from './card/card.ts';",
			"export { default as menu } from './menu/menu.ts';",
		].join('\n'));

		const changes = await compareRuleSources(baseRoot, headRoot);

		expect(changes.get('card')?.source).toBe('unchanged');
		expect(changes.get('menu')?.source).toBe('unchanged');
	});

	it('Selects the consumer of a moved named re-export and its project', async () => {
		renameSync(join(headRoot, helpers, 'card.ts'), join(headRoot, helpers, 'renamed.ts'));
		write(headRoot, `${helpers}/index.ts`, "export * from './renamed';\nexport * from './menu';");

		await expect(select(`${helpers}/card.ts`, `${helpers}/renamed.ts`, `${helpers}/index.ts`)).resolves
			.toStrictEqual(['card/lint', 'project/warm']);
	});

	it('Skips type-only edits and selects only runtime and fixture consumers', async () => {
		write(headRoot, `${helpers}/menu.ts`, "import type { Card } from './card';\nexport const menu = () => 'menu';");

		await expect(select(`${helpers}/menu.ts`, 'README.md', 'src/menu.test.ts')).resolves.toStrictEqual([]);

		const typeOnly = await compareRuleSources(baseRoot, headRoot);

		expect(typeOnly.get('menu')?.source).toBe('unchanged');

		write(headRoot, `${helpers}/menu.ts`, "export const menu = () => 'open-menu';");

		await expect(select(`${helpers}/menu.ts`)).resolves.toStrictEqual(['menu/lint']);

		const changes = await compareRuleSources(baseRoot, headRoot);

		expect(changes.get('menu')?.source).toBe('changed');
		expect(changes.get('card')?.source).toBe('unchanged');
		await expect(select('performance/fixtures/card/example.css')).resolves.toStrictEqual(['card/lint']);
	});

	it('Marks only an unresolved rule as unknown', async () => {
		write(headRoot, `${helpers}/menu.ts`, 'export const menu = (path) => import(path);');
		const changes = await compareRuleSources(baseRoot, headRoot);

		expect(changes.get('menu')?.source).toBe('unknown');
		expect(changes.get('card')?.source).toBe('unchanged');
	});
});
