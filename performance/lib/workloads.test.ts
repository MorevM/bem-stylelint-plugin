import { describe, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configs, schemas } from './__tests__/fixtures.ts';
import { selectChanged } from './select.ts';
import { compatibleRows, hasSameInputs, loadWorkloads, readJson } from './workloads.ts';

const root = process.cwd();
const workloads = await loadWorkloads(root);

async function selectFixture(path: string) {
	const selected = await selectChanged({ baseRoot: root, headRoot: root, paths: [path], workloads, before: workloads });
	return [...selected.keys()].sort((a, b) => a.localeCompare(b, 'en'));
}

describe('Configured benchmark workloads', () => {
	it('Includes every rule option in a measured configuration', () => {
		for (const [file, { secondary }] of Object.entries(schemas)) {
			const rule = file.split('/').at(-2);
			assert.ok(rule);
			const options = new Set(workloads.filter((row) => row.rule === rule && row.mode === 'lint').flatMap((row) =>
				Object.keys(configs[`performance/${row.config}`].rules[`@morev/bem/${rule}`][1])));

			expect({ [rule]: options }).toStrictEqual({ [rule]: new Set(Object.keys(secondary.wrapped.entries)) });
		}
	});

	it('Selects only the scenario using an edited input and both modes of an edited configuration', async () => {
		await expect(selectFixture('performance/fixtures/no-grouped-entities/stress.scss')).resolves.toStrictEqual([
			'no-grouped-entities/stress/fix', 'no-grouped-entities/stress/lint',
		]);
		await expect(selectFixture('performance/fixtures/no-grouped-entities/strict/stress.scss')).resolves.toStrictEqual([
			'no-grouped-entities/strict/stress/fix', 'no-grouped-entities/strict/stress/lint',
		]);
		await expect(selectFixture('performance/fixtures/order/flat/stylelint.config.mjs')).resolves.toStrictEqual([
			'order/flat/representative/fix', 'order/flat/representative/lint',
			'order/flat/stress/fix', 'order/flat/stress/lint',
		]);
		await expect(selectFixture('performance/project/stylelint.config.mjs')).resolves.toStrictEqual([
			'project/cli', 'project/warm',
		]);
	});

	it('Exercises the reporting path of every enabled project rule', () => {
		const project = workloads.find(({ id }) => id === 'project/warm');
		assert.ok(project?.rules);
		const expected = readJson<Record<string, string[]>>(join(root, 'performance/project/expected.json'));
		const warnings = Object.values(expected).flat();
		const missing = project.rules.filter((rule) => !warnings.some((warning) => warning.endsWith(`(${rule})`)));

		expect(missing).toStrictEqual([]);
	});

	it('Compares existing scenarios only when their rules are available on the base revision', () => {
		const original = { id: 'card/lint', rule: 'card' };
		const added = { id: 'card/hover/lint', rule: 'card' };
		const project = { id: 'project/warm', rule: 'project', rules: ['@morev/bem/card', '@morev/bem/menu'] };
		const rows = compatibleRows([original, added, project], [original, project], ['@morev/bem/card']);

		expect(rows.map(({ reason }) => reason)).toStrictEqual([
			undefined, 'new workload in candidate', 'base does not provide @morev/bem/menu',
		]);
	});

	it('Uses revision-specific expectations for identical inputs across directory renames', () => {
		const row = workloads.find(({ id }) => id === 'order/flat/stress/fix');
		const project = workloads.find(({ id }) => id === 'project/warm');
		assert.ok(row?.mode === 'fix' && project?.mode === 'warm');
		const candidate = join(root, 'performance');
		const temporary = mkdtempSync(join(tmpdir(), 'perf-inputs-'));
		const base = join(temporary, 'benchmarks');
		try {
			for (const folder of ['fixtures/order/flat', 'project']) {
				cpSync(join(candidate, folder), join(base, folder), { recursive: true });
			}
			appendFileSync(join(base, row.fixed), '\n');
			appendFileSync(join(base, 'project/expected.json'), '\n');

			expect(hasSameInputs(row, row, base, candidate)).toBe(true);
			expect(hasSameInputs(project, project, base, candidate)).toBe(true);
			expect(hasSameInputs(row, { ...row, filename: 'other.css' }, base, candidate)).toBe(false);

			for (const file of [row.config, row.input, `project/${project.config}`, `project/${project.inputs[0]}`]) {
				const workload = file.startsWith('project/') ? project : row;
				appendFileSync(join(base, file), '\n');

				expect(hasSameInputs(workload, workload, base, candidate)).toBe(false);

				cpSync(join(candidate, file), join(base, file));
			}
		} finally {
			rmSync(temporary, { recursive: true, force: true });
		}
	});
});
