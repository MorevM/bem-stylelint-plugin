import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import stylelint from 'stylelint';
import { diagnostics } from './diagnostics.ts';
import { readJson } from './workloads.ts';
import type { LinterResult, LintResult } from 'stylelint';
import type { SpawnSyncReturns } from 'node:child_process';
import type { Revision } from './measure.ts';
import type { Workload } from './workloads.ts';

/**
 * Raw results stay unprocessed until the timed batch finishes.
 */
type Measurement = {
	/**
	 * Run the CLI synchronously or wait for the Stylelint API.
	 */
	run: () => SpawnSyncReturns<string> | Promise<LinterResult>;

	/**
	 * Check diagnostics and the stability of any autofix outside the timed interval.
	 */
	verify: (output: SpawnSyncReturns<string> | LinterResult) => void | Promise<void>;
};

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('stylelint/package.json')), 'bin/stylelint.mjs');

export function measurement(row: Workload, revision: Revision, fixtures: string): Measurement {
	const { cwd } = revision;
	if (row.rules) {
		const configFile = join(cwd, row.config);
		const expected = readJson<Record<string, string[]>>(join(fixtures, 'project/expected.json'));
		const run = row.mode === 'cli'
			? () => spawnSync(process.execPath, [cli, '--config', configFile, '--formatter', 'json', ...row.inputs], {
				cwd, encoding: 'utf8',
			})
			: () => stylelint.lint({ cwd, configFile, files: row.inputs, cache: false });
		return {
			run,
			verify: (output) => {
				if ('results' in output) {
					assert.deepEqual(diagnostics(output.results), expected);
					return;
				}
				if (output.error) throw output.error;
				const hasWarnings = Object.values(expected).some((warnings) => warnings.length);
				assert.equal(output.status, hasWarnings ? 2 : 0, output.stderr);
				assert.deepEqual(diagnostics(JSON.parse(output.stderr) as LintResult[]), expected);
			},
		};
	}

	const code = readFileSync(join(cwd, row.input), 'utf8');
	const shouldFix = row.mode === 'fix';
	const expected = shouldFix && readFileSync(join(fixtures, row.fixed), 'utf8');
	if (shouldFix) assert.notEqual(expected, code, `Expected a real edit in ${row.id}`);
	const ruleConfig = join(cwd, row.config);
	const expectedDiagnostics = { [basename(row.filename)]: row.warnings };
	const options = {
		cwd, code, codeFilename: join(dirname(ruleConfig), row.filename), fix: shouldFix, configFile: ruleConfig,
	};
	return {
		run: () => stylelint.lint(options),
		verify: async (result) => {
			assert.ok('results' in result);
			const { results, code: output } = result;
			assert.deepEqual(diagnostics(results), expectedDiagnostics);
			if (!shouldFix) {
				if (row.expectUnchanged) {
					const fixed = await stylelint.lint({ ...options, fix: true });
					assert.equal(fixed.code, code);
					assert.deepEqual(diagnostics(fixed.results), expectedDiagnostics);
				}
				return;
			}
			assert.equal(output, expected);
			const repeated = await stylelint.lint({ ...options, code: output });
			assert.equal(repeated.code, output, 'Second fix changed the stylesheet');
			assert.deepEqual(diagnostics(repeated.results), expectedDiagnostics);
		},
	};
}
