import { describe, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tsObject } from '@morev/utils';
import { rulesMeta } from '#modules/meta';
import { createDefineRules } from '../../src/index.ts';
import { configs, plugins, schemas } from './__tests__/fixtures.ts';
import { selectChanged } from './select.ts';
import { compatibleRows, hasSameInputs, loadWorkloads, readJson, verifyCoverage } from './workloads.ts';

const root = process.cwd();
const workloads = await loadWorkloads(root);

async function selectFixture(path: string) {
	const selected = await selectChanged({ baseRoot: root, headRoot: root, paths: [path], workloads, before: workloads });
	return [...selected.keys()].sort((a, b) => a.localeCompare(b, 'en'));
}

describe('Configured benchmark workloads', () => {
	it('Keeps exported rules, schemas and measured scenarios in sync with the rule directories', () => {
		const rules = plugins.map(({ ruleName }) => ruleName);
		const fixable = plugins.filter(({ rule }) => rule.meta?.fixable).map(({ ruleName }) => ruleName);
		const names = rulesMeta.map(({ name }) => name);
		const schemasByName = names.map((name) => `src/rules/${name}/${name}.schema.ts`);
		const types = names.map((name) => `src/rules/${name}/${name}.types.ts`);
		const inputs = workloads.flatMap(({ files }) => files);
		const missing = [...types, ...inputs].filter((file) => !existsSync(join(root, file)));

		expect(rules).toHaveLength(names.length);
		expect(new Set(rules)).toStrictEqual(new Set(names.map((name) => `@morev/bem/${name}`)));
		expect(new Set(Object.keys(schemas))).toStrictEqual(new Set(schemasByName));
		expect(missing).toStrictEqual([]);

		verifyCoverage(workloads, { rules, fixable });
	});

	it('Requires a real fix even when a rule has unchanged scenarios', () => {
		const ruleName = '@morev/bem/no-detached-entities';
		const unchanged = workloads.filter((row) => row.rule === 'no-detached-entities'
			&& row.mode === 'lint' && row.expectUnchanged);

		expect(() => verifyCoverage(unchanged, { rules: [ruleName], fixable: [ruleName] }))
			.toThrow(`Missing autofix fixture for ${ruleName}`);
	});

	it('Applies shared BEM options exactly to the rules that declare them', () => {
		const separators = { element: '__' };
		const utilityClasses = ['is-*', /^js-/u];
		const defineRules = createDefineRules({ separators, utilityClasses });
		const inputs = tsObject.fromEntries(rulesMeta.map(({ id }) => [id, true] as const));
		const settings = defineRules<Record<typeof rulesMeta[number]['id'], true>>(inputs);
		for (const { id, name } of rulesMeta) {
			const schema = schemas[`src/rules/${name}/${name}.schema.ts`];
			const options = settings[id][1];

			const { entries } = schema.secondary.wrapped;
			const expected = {
				...('separators' in entries && { separators }),
				...('utilityClasses' in entries && { utilityClasses }),
			};

			expect({ [id]: options }).toStrictEqual({ [id]: expected });
		}
	});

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
