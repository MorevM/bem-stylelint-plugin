import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import stylelint from 'stylelint';
import { diagnostics } from './diagnostics.mjs';
import { readJson } from './workloads.mjs';

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('stylelint/package.json')), 'bin/stylelint.mjs');

function measurement(row, revision, fixtures) {
	const { cwd } = revision;
	if (row.rule === 'project') {
		const configFile = join(cwd, row.config);
		const expected = readJson(join(fixtures, 'project/expected.json'));
		const verify = (results) => assert.deepEqual(diagnostics(results), expected);
		if (row.mode === 'cli') {
			return {
				run: () => spawnSync(process.execPath, [cli, '--config', configFile, '--formatter', 'json', ...row.inputs], {
					cwd, encoding: 'utf8',
				}),
				verify: ({ status, stderr, error }) => {
					if (error) throw error;
					const hasWarnings = Object.values(expected).some((warnings) => warnings.length);
					assert.equal(status, hasWarnings ? 2 : 0, stderr);
					verify(JSON.parse(stderr));
				},
			};
		}
		return {
			run: () => stylelint.lint({ cwd, configFile, files: row.inputs, cache: false }),
			verify: ({ results }) => verify(results),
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
		verify: async ({ results, code: output }) => {
			assert.deepEqual(diagnostics(results), expectedDiagnostics);
			if (!shouldFix) return;
			assert.equal(output, expected);
			const repeated = await stylelint.lint({ ...options, code: output });
			assert.equal(repeated.code, output, 'Second fix changed the stylesheet');
			assert.deepEqual(diagnostics(repeated.results), expectedDiagnostics);
		},
	};
}

const { row, revision, fixtures } = workerData;
const task = measurement(row, revision, fixtures);
async function batch(iterations) {
	const results = [];
	const start = performance.now();
	// eslint-disable-next-line no-await-in-loop -- The batch measures sequential calls in one warmed isolate.
	for (let i = 0; i < iterations; i++) results.push(await task.run());
	const duration = (performance.now() - start) / iterations;
	// eslint-disable-next-line no-await-in-loop -- Autofix checks share the isolate and run outside the timed batch.
	for (const result of results) await task.verify(result);
	return duration;
}

parentPort.on('message', async ({ iterations, warmups }) => {
	try {
		// eslint-disable-next-line no-await-in-loop -- Each warm-up must finish before the measured batch.
		for (let i = 0; i < warmups; i++) await batch(iterations);
		parentPort.postMessage({ duration: await batch(iterations) }, []);
	} catch (error) {
		parentPort.postMessage({ error: error.message }, []);
	}
});
