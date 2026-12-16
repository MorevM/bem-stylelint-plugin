import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isError } from '@morev/utils';
import { copyWorkingTree, git } from './lib/repository.ts';
import { readJson } from './lib/workloads.ts';
import type { Report } from './lib/report-types.ts';

const { values } = parseArgs({ options: { trials: { type: 'string', default: '1' } } });
const identicalTrials = Number(values.trials);
assert.ok(Number.isSafeInteger(identicalTrials) && identicalTrials > 0, '--trials must be a positive integer');

const reports = resolve('.tmp/performance/calibration');
mkdirSync(reports, { recursive: true });
const output = mkdtempSync(join(reports, 'run-'));
const checkout = mkdtempSync(join(tmpdir(), 'bem-calibration-'));
const env: NodeJS.ProcessEnv = { ...process.env, PERF_BASE_PACKAGE: '', GITHUB_STEP_SUMMARY: '' };
for (const name of git('rev-parse', '--local-env-vars').trim().split('\n')) delete env[name];
const options = { cwd: checkout, env, stdio: 'inherit' } as const;

try {
	copyWorkingTree(checkout);
	execFileSync('git', ['init', '--quiet', '--template=', '.'], options);
	execFileSync('git', ['config', '--local', 'core.hooksPath', '/dev/null'], options);
	execFileSync('git', ['add', '--force', '.'], options);
	execFileSync('git', ['-c', 'user.name=Performance calibration', '-c', 'user.email=performance@localhost',
		'commit', '--quiet', '--no-gpg-sign', '-m', 'Calibration snapshot'], options);
	symlinkSync(resolve('node_modules'), join(checkout, 'node_modules'), 'dir');

	for (let index = 0; index <= identicalTrials; index++) {
		const isPositive = index === identicalTrials;
		const trial = isPositive ? 'slowdown' : String(index + 1);
		if (isPositive) execFileSync('git', ['apply', 'performance/controls/slow-rule.patch'], options);
		const file = join(output, `${trial}.json`);
		process.stdout.write(`Calibration trial ${trial}: ${file}\n`);
		try {
			execFileSync(process.execPath, ['performance/run.ts', '--all', '--base', 'HEAD', '--output', file], options);
			const { results, ruleSources, selection } = readJson<Report>(file);
			assert.ok(selection && ruleSources);
			assert.ok(results.length > 0 && results.every((row) => row.status === 'compared'));
			assert.deepEqual(results.map(({ id }) => id), Object.keys(selection));
			const changes = results.filter((row) => row.verdict).map(({ id, verdict }) => [id, verdict]);
			assert.deepEqual(changes, isPositive ? [['no-side-effects/representative/lint', 'slower']] : []);
			const rules = new Set(results.map(({ id }) => id.split('/')[0]));
			rules.delete('project');
			assert.ok(rules.size > 0);
			for (const rule of rules) {
				assert.equal(ruleSources[rule], isPositive && rule === 'no-side-effects' ? 'changed' : 'unchanged');
			}
		} catch (error) {
			console.error(`Calibration trial ${trial} failed: ${isError(error) ? error.message : String(error)}`);
			process.exitCode = 1;
		}
	}
} finally {
	rmSync(checkout, { recursive: true, force: true });
}
