import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { tsObject } from '@morev/utils';
import { loadWorkloads, readJson } from '../../performance/lib/workloads.ts';
import { projectPath } from '../project.ts';
import { comparison } from './comparison.ts';
import { plan } from './plan.ts';
import type { AffectedPlan } from './plan.ts';

const { values } = parseArgs({
	options: {
		help: { type: 'boolean', short: 'h' },
		base: { type: 'string' }, file: { type: 'string', multiple: true },
		json: { type: 'boolean' }, test: { type: 'boolean' }, list: { type: 'boolean' },
	},
});

const help = [
	'pnpm affected [options]       Preview affected rules, tests and performance scenarios.',
	'pnpm test:affected [options]  Run the selected tests and any listed type or package checks.',
	'',
	'By default, compare the working tree with the merge base of HEAD and origin/master.',
	'This includes commits on the branch and uncommitted changes.',
	'',
	'  --base <ref>   Use the merge base with another ref. Use --base HEAD for uncommitted changes only.',
	'  --file <path>  Inspect a file independently of Git. Repeat for multiple files. Incompatible with --base.',
	'  --list         Preview the test:affected plan without running checks.',
	'  --json         Print the plan and selection reasons as JSON. With test:affected, also pass --list.',
	'  -h, --help     Show this help.',
	'',
	'Rules, tests and performance scenarios can each require a full run for different reasons.',
	'Changes to package.json are compared by field. Adding a helper script leaves the selection unchanged.',
	'Changes to pnpm-lock.yaml or pnpm-workspace.yaml select all rules, tests and scenarios.',
	'',
	'Examples',
	'  pnpm affected --base HEAD',
	'  pnpm affected --file src/modules/postcss/get-rule-content-meta/get-rule-content-meta.ts',
	'  pnpm test:affected --list --json',
].join('\n');

async function inspect(): Promise<AffectedPlan> {
	if (values.file) {
		const headRoot = process.cwd();
		const paths = values.file.map((file) => projectPath(headRoot, file));
		for (const path of paths) {
			assert.ok(!path.startsWith('../') && statSync(path).isFile(), `Expected a repository file: ${path}`);
		}
		return plan({ headRoot, paths, before: [], workloads: await loadWorkloads(headRoot) }, true);
	}
	const temporary = mkdtempSync(join(tmpdir(), 'bem-affected-'));
	try {
		return await plan(await comparison(temporary, values.base));
	} finally {
		rmSync(temporary, { recursive: true, force: true });
	}
}

function printList(title: string, entries: string[]) {
	process.stdout.write(`${title} (${entries.length})\n`);
	for (const entry of entries) process.stdout.write(`  ${entry}\n`);
}

function execute(command: string, args: string[]) {
	const child = spawnSync(command, args, { stdio: 'inherit' });
	if (child.error) throw child.error;
	if (child.status !== 0) process.exitCode = child.status ?? 1;
}

function run(name: string, bin: string, args: string[]) {
	const require = createRequire(import.meta.url);
	const manifest = require.resolve(`${name}/package.json`);
	const packageJson = readJson<{ bin: Record<string, string> }>(manifest);
	const script = join(dirname(manifest), packageJson.bin[bin]);
	execute(process.execPath, [script, ...args]);
}

function printReasons(reasons: AffectedPlan['reasons']) {
	const labels = {
		rules: 'All rules', tests: 'All Vitest tests', scenarios: 'All performance scenarios',
		typecheck: 'TypeScript check', package: 'pnpm test:package',
	};
	for (const [scope, entries] of tsObject.entries(reasons)) {
		if (entries.length) process.stdout.write(`${labels[scope]} ← ${entries.join(', ')}\n`);
	}
}

function runTests(result: AffectedPlan) {
	if (result.tests.length) run('vitest', 'vitest', ['run', ...result.tests]);
	else process.stdout.write('No affected Vitest tests.\n');
	if (result.typecheck) {
		process.stdout.write('Checking TypeScript types…\n');
		run('typescript', 'tsc', ['--noEmit']);
	}
	if (result.package) execute('pnpm', ['test:package']);
}

if (values.help) {
	process.stdout.write(`${help}\n`);
} else {
	assert.ok(!values.test || !values.json || values.list, 'Use --list with --json to preview tests');
	assert.ok(!values.file || !values.base, 'Choose either --base or --file');

	const result = await inspect();
	if (values.json) {
		process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
	} else if (values.test && !values.list) {
		printReasons({ ...result.reasons, rules: [], scenarios: [] });
		runTests(result);
	} else {
		printReasons(result.reasons);
		printList('Affected rules', Object.entries(result.rules).map(([name, paths]) => `${name} ← ${paths.join(', ')}`));
		printList('Related tests', result.tests);
		if (result.typecheck && !result.reasons.typecheck.length) process.stdout.write('TypeScript check required.\n');
		printList('Performance scenarios', result.scenarios);
	}
}
