import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { arch, cpus, platform, release, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { measure, prepareRevision } from './lib/measure.mjs';
import { saveReport } from './lib/report.mjs';
import { buildRevisions, changedPaths, extractBase, fingerprint, git } from './lib/repository.mjs';
import { compareRuleSources, selectChanged, selectPullRequest } from './lib/select.mjs';
import { hasSameInputs, loadWorkloads, readJson } from './lib/workloads.mjs';

const { values } = parseArgs({
	options: {
		rule: { type: 'string' }, project: { type: 'boolean' }, all: { type: 'boolean' },
		pr: { type: 'boolean' }, changed: { type: 'boolean' }, list: { type: 'boolean' },
		base: { type: 'string', default: 'origin/master' },
		output: { type: 'string', default: '.tmp/performance/report.json' },
	},
});
assert.ok([values.rule, values.project, values.all, values.changed, values.pr].filter(Boolean).length <= 1,
	'Choose one of --rule, --project, --all, --changed or --pr');
const root = process.cwd();
const fixtures = join(root, 'performance');
const protocol = readJson(join(fixtures, 'protocol.json'));
const candidate = git('rev-parse', 'HEAD').trim();
const dirty = changedPaths(candidate);
const report = {
	base: values.base, candidate, dirty, workingTreeHash: fingerprint(dirty), protocol,
	environment: {
		packageManager: process.env.npm_config_user_agent,
		node: process.version, stylelint: createRequire(import.meta.url)('stylelint/package.json').version,
		os: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
	},
	selection: {}, results: [],
};
async function recordRuleSources(baseRoot, headRoot) {
	try {
		const sources = await compareRuleSources(baseRoot, headRoot);
		report.ruleSources = Object.fromEntries([...sources].map(([name, { source }]) => [name, source]));
		for (const [name, { error }] of sources) {
			if (error) console.warn(`Could not compare source for ${name}: ${error}`);
		}
	} catch (error) {
		report.ruleSourceError = error.message;
		console.warn(`Could not compare rule sources: ${error.message}`);
	}
}
const temporary = mkdtempSync(join(tmpdir(), 'bem-perf-'));
try {
	const base = git('merge-base', '--', values.base, candidate).trim();
	report.base = base;
	const baseRoot = extractBase(temporary, base);
	const baseSuite = existsSync(join(baseRoot, 'performance/fixtures')) ? 'performance' : 'benchmarks';
	const baseFixtures = join(baseRoot, baseSuite);
	const before = existsSync(join(baseFixtures, 'fixtures')) ? await loadWorkloads(baseRoot, baseSuite) : [];
	const changes = changedPaths(base);
	const workloads = await loadWorkloads(root);
	const requested = values.rule?.replace(/^@morev\/bem\//u, '');
	if (values.rule) {
		assert.ok(workloads.some(({ rule }) => rule === requested && rule !== 'project'),
			`Unknown rule: ${values.rule}`);
	}
	let selection;
	if (values.pr) {
		await recordRuleSources(baseRoot, root);
		selection = selectPullRequest(workloads, report.ruleSources);
	} else if (values.all || values.project || requested) {
		const rows = workloads.filter(({ rule }) => values.all || rule === (values.project ? 'project' : requested));
		selection = new Map(rows.map(({ id }) => [id, ['explicit selection']]));
	} else {
		selection = await selectChanged({ baseRoot, headRoot: root, before, workloads, paths: changes });
	}
	report.selection = Object.fromEntries(selection);
	if (values.list) {
		for (const [id, reasons] of selection) process.stdout.write(`${id} — ${reasons.join('; ')}\n`);
		if (!selection.size) process.stdout.write('No affected runtime workloads.\n');
	} else if (selection.size) {
		process.stdout.write(`Measuring ${selection.size} workloads…\n`);
	}
	if (selection.size && !values.list) {
		assert.equal(report.environment.stylelint, protocol.stylelint, 'Install the locked Stylelint version');
		const headRoot = buildRevisions(baseRoot, temporary, process.env.PERF_BASE_PACKAGE);
		const revisions = {
			base: await prepareRevision(baseRoot, temporary, fixtures, 'base'),
			candidate: await prepareRevision(headRoot, temporary, fixtures, 'candidate'),
		};
		const covered = new Set(workloads.filter(({ mode }) => mode === 'lint').map(({ rule }) => `@morev/bem/${rule}`));
		assert.deepEqual(covered, new Set(revisions.candidate.rules), 'Every exported rule needs benchmark inputs');
		const fixIds = new Set(workloads.filter(({ mode }) => mode === 'fix').map(({ id }) => id));
		for (const { id, rule, mode } of workloads) {
			if (mode !== 'lint' || !revisions.candidate.fixable.includes(`@morev/bem/${rule}`)) continue;
			assert.ok(fixIds.has(id.replace(/\/lint$/u, '/fix')), `Missing autofix fixture for ${id}`);
		}
		if (!values.pr) await recordRuleSources(baseRoot, headRoot);
		const previousRows = new Map(before.map((row) => [row.id, row]));
		for (const row of workloads) {
			if (!selection.has(row.id)) continue;
			const required = row.rules ?? [`@morev/bem/${row.rule}`];
			const missing = required.filter((rule) => !revisions.base.rules.includes(rule));
			let reason;
			if (missing.length) reason = `base does not provide ${missing.join(', ')}`;
			else if (before.length && !previousRows.has(row.id)) reason = 'new workload in candidate';
			const previous = previousRows.get(row.id);
			const baseline = hasSameInputs(row, previous, baseFixtures, fixtures)
				? { row: previous, fixtures: baseFixtures }
				: { row, fixtures };
			const expectations = { base: baseline, candidate: { row, fixtures } };
			// eslint-disable-next-line no-await-in-loop -- Workloads must have exclusive use of the runner.
			report.results.push(await measure(row, revisions, expectations, protocol, reason));
		}
	}
} catch (error) {
	report.error = error.stack;
	process.exitCode = 1;
} finally {
	rmSync(temporary, { recursive: true, force: true });
	if (!values.list) saveReport(resolve(values.output), report, process.env.GITHUB_STEP_SUMMARY);
	else if (report.error) console.error(report.error);
}
if (report.results.some(({ status }) => status === 'failed')) process.exitCode = 1;
