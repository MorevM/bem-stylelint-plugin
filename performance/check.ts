import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { asyncArray, isError } from '@morev/utils';
import { build } from 'esbuild';
import { comparison } from '../scripts/affected/comparison.ts';
import { prepareRevision } from './lib/measure.ts';
import { measurement } from './lib/measurement.ts';
import { prepareBaseDependencies } from './lib/repository.ts';
import { selectChanged } from './lib/select.ts';
import { compatibleRows, hasSameInputs, verifyCoverage } from './lib/workloads.ts';
import type { Revision } from './lib/measure.ts';
import type { RevisionLabel } from './lib/report-types.ts';
import type { Workload } from './lib/workloads.ts';

const { values } = parseArgs({
	options: {
		rule: { type: 'string' }, affected: { type: 'boolean' }, base: { type: 'string' },
	},
});
assert.ok(!values.rule || !values.affected, 'Choose either --rule or --affected');
const temporary = mkdtempSync(join(tmpdir(), 'bem-fixtures-'));
const fixtures = join(process.cwd(), 'performance');

async function verify(rows: Workload[], revision: Revision, label: string) {
	await asyncArray(rows).forEach(async (row) => {
		try {
			const task = measurement(row, revision, fixtures);
			await task.verify(await task.run());
		} catch (error) {
			console.error(`${label} failed for ${row.id}\n${isError(error) ? error.stack ?? error.message : String(error)}`);
			process.exitCode = 1;
		}
	});
	process.stdout.write(`${label} checked ${rows.length} scenarios.\n`);
}

// Build both revisions in isolation without generating declarations or relying on a local dist.
async function bundle(root: string, label: RevisionLabel) {
	const dist = join(temporary, `${label}-dist`);
	await build({
		absWorkingDir: root, entryPoints: ['src/index.ts', 'src/constants.ts'], outdir: dist,
		bundle: true, format: 'esm', platform: 'node', packages: 'external',
	});
	return prepareRevision(root, temporary, fixtures, label, dist);
}

async function check() {
	const context = await comparison(temporary, values.base);
	const { workloads, before, baseRoot, baseFixtures } = context;
	let rows = workloads;
	if (values.affected) {
		const selection = await selectChanged(context);
		rows = workloads.filter(({ id }) => selection.has(id));
	} else if (values.rule) {
		const name = values.rule.replace(/^@morev\/bem\//u, '');
		assert.ok(workloads.some(({ rule }) => rule === name && rule !== 'project'), `Unknown rule: ${name}`);
		rows = workloads.filter(({ rule, rules }) => rule === name || rules?.includes(`@morev/bem/${name}`));
	}
	if (!rows.length) {
		process.stdout.write('No affected fixtures.\n');
		return;
	}

	const candidate = await bundle(process.cwd(), 'candidate');
	verifyCoverage(workloads, candidate);
	await verify(rows, candidate, 'Candidate');

	// Only existing workloads with edited inputs use the new expectations on the base build.
	const previous = new Map(before.map((row) => [row.id, row]));
	const changed = rows.filter((row) => previous.has(row.id)
		&& !hasSameInputs(row, previous.get(row.id), baseFixtures, fixtures));
	if (!changed.length) return;
	prepareBaseDependencies(baseRoot);
	const base = await bundle(baseRoot, 'base');
	const comparable = compatibleRows(changed, before, base.rules).filter(({ reason }) => !reason);
	await verify(comparable.map(({ row }) => row), base, 'Base');
}

try {
	await check();
} finally {
	rmSync(temporary, { recursive: true, force: true });
}
