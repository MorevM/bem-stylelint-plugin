import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { selectChanged } from './select.mjs';
import { hasSameInputs, loadWorkloads, readJson } from './workloads.mjs';

const root = process.cwd();
const workloads = await loadWorkloads(root);

async function selectFixture(path) {
	const selected = await selectChanged({ baseRoot: root, headRoot: root, paths: [path], workloads, before: workloads });
	return [...selected.keys()].sort((a, b) => a.localeCompare(b, 'en'));
}

describe('Configured benchmark workloads', () => {
	it('Includes every rule option in a measured configuration', () => {
		const schemas = import.meta.glob('/src/rules/*/*.schema.ts', { eager: true, import: 'schema' });
		const configs = import.meta.glob('/benchmarks/fixtures/**/stylelint.config.mjs', { eager: true, import: 'default' });
		for (const [file, { secondary }] of Object.entries(schemas)) {
			const rule = file.split('/').at(-2);
			const options = new Set(workloads.filter((row) => row.rule === rule && row.mode === 'lint').flatMap((row) =>
				Object.keys(configs[`/benchmarks/${row.config}`].rules[`@morev/bem/${rule}`][1])));

			expect({ [rule]: options }).toStrictEqual({ [rule]: new Set(Object.keys(secondary.wrapped.entries)) });
		}
	});

	it('Selects only the scenario using an edited input and both modes of an edited configuration', async () => {
		await expect(selectFixture('benchmarks/fixtures/no-grouped-entities/stress.scss')).resolves.toStrictEqual([
			'no-grouped-entities/stress/lint',
		]);
		await expect(selectFixture('benchmarks/fixtures/no-grouped-entities/strict/stress.scss')).resolves.toStrictEqual([
			'no-grouped-entities/strict/stress/lint',
		]);
		await expect(selectFixture('benchmarks/fixtures/order/flat/stylelint.config.mjs')).resolves.toStrictEqual([
			'order/flat/representative/fix', 'order/flat/representative/lint',
			'order/flat/stress/fix', 'order/flat/stress/lint',
		]);
		await expect(selectFixture('benchmarks/project/stylelint.config.mjs')).resolves.toStrictEqual([
			'project/cli', 'project/warm',
		]);
	});

	it('Exercises the reporting path of every enabled project rule', () => {
		const project = workloads.find(({ id }) => id === 'project/warm');
		const warnings = Object.values(readJson(join(root, 'benchmarks/project/expected.json'))).flat();
		const missing = project.rules.filter((rule) => !warnings.some((warning) => warning.endsWith(`(${rule})`)));

		expect(missing).toStrictEqual([]);
	});

	it('Uses revision-specific expectations only for identical benchmark inputs', () => {
		const row = workloads.find(({ id }) => id === 'order/flat/stress/fix');
		const project = workloads.find(({ id }) => id === 'project/warm');

		expect(hasSameInputs(row, row, new Set([row.manifest, `benchmarks/${row.fixed}`]))).toBe(true);
		expect(hasSameInputs(row, row, new Set([`benchmarks/${row.config}`]))).toBe(false);
		expect(hasSameInputs(row, row, new Set([`benchmarks/${row.input}`]))).toBe(false);
		expect(hasSameInputs(row, { ...row, filename: 'other.css' }, new Set())).toBe(false);
		expect(hasSameInputs(project, project, new Set(['benchmarks/project/expected.json']))).toBe(true);
		expect(hasSameInputs(project, project, new Set([`benchmarks/project/${project.config}`]))).toBe(false);
		expect(hasSameInputs(project, project, new Set([`benchmarks/project/${project.inputs[0]}`]))).toBe(false);
	});
});
