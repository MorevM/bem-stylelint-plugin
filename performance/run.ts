import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { arch, cpus, platform, release, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isError } from '@morev/utils';
import { comparison } from '../scripts/affected/comparison.ts';
import { compareRuleSources } from '../scripts/affected/runtime.ts';
import { measure, prepareRevision } from './lib/measure.ts';
import { saveReport } from './lib/report.ts';
import { buildRevisions, changedPaths, fingerprint, git } from './lib/repository.ts';
import { selectChanged, selectPullRequest } from './lib/select.ts';
import { compatibleRows, hasSameInputs, readJson, verifyCoverage } from './lib/workloads.ts';
import type { Protocol, Report } from './lib/report-types.ts';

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
const protocol = readJson<Protocol>(join(fixtures, 'protocol.json'));
const candidate = git('rev-parse', 'HEAD').trim();
const dirty = changedPaths(candidate);
const stylelintVersion: string = createRequire(import.meta.url)('stylelint/package.json').version;
const report: Report = {
	base: values.base, candidate, dirty, workingTreeHash: fingerprint(dirty), protocol,
	environment: {
		packageManager: process.env.npm_config_user_agent,
		node: process.version, stylelint: stylelintVersion,
		os: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
	},
	selection: {}, results: [],
};

async function recordRuleSources(baseRoot: string, headRoot: string) {
	try {
		const sources = await compareRuleSources(baseRoot, headRoot);
		report.ruleSources = Object.fromEntries([...sources].map(([name, { source }]) => [name, source]));
		for (const [name, { error }] of sources) {
			if (error) console.warn(`Could not compare source for ${name}: ${error}`);
		}
	} catch (error) {
		report.ruleSourceError = isError(error) ? error.message : String(error);
		console.warn(`Could not compare rule sources: ${report.ruleSourceError}`);
	}
}
const temporary = mkdtempSync(join(tmpdir(), 'bem-perf-'));
try {
	const context = await comparison(temporary, values.base);
	const { baseRoot, baseFixtures, before, workloads } = context;
	report.base = context.base;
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
		const target = values.project ? 'project' : requested;
		const rows = values.all ? workloads : workloads.filter(({ rule }) => rule === target);
		selection = new Map(rows.map(({ id }) => [id, ['explicit selection']]));
	} else {
		selection = await selectChanged(context);
	}
	report.selection = Object.fromEntries(selection);
	if (values.list) {
		for (const [id, reasons] of selection) process.stdout.write(`${id} — ${reasons.join('; ')}\n`);
		if (!selection.size) process.stdout.write('No affected runtime workloads.\n');
	} else if (selection.size) {
		process.stdout.write(`Measuring ${selection.size} workloads…\n`);
	}
	if (selection.size && !values.list) {
		assert.equal(stylelintVersion, protocol.stylelint, 'Install the locked Stylelint version');
		const headRoot = buildRevisions(baseRoot, temporary, process.env.PERF_BASE_PACKAGE);
		const revisions = {
			base: await prepareRevision(baseRoot, temporary, fixtures, 'base'),
			candidate: await prepareRevision(headRoot, temporary, fixtures, 'candidate'),
		};
		verifyCoverage(workloads, revisions.candidate);
		if (!values.pr) await recordRuleSources(baseRoot, headRoot);
		const rows = workloads.filter(({ id }) => selection.has(id));
		for (const { row, previous, reason } of compatibleRows(rows, before, revisions.base.rules)) {
			const baseline = previous && hasSameInputs(row, previous, baseFixtures, fixtures)
				? { row: previous, fixtures: baseFixtures }
				: { row, fixtures };
			const expectations = { base: baseline, candidate: { row, fixtures } };
			// eslint-disable-next-line no-await-in-loop -- Workloads must have exclusive use of the runner.
			report.results.push(await measure(row, revisions, expectations, protocol, reason));
		}
	}
} catch (error) {
	report.error = isError(error) ? error.stack ?? error.message : String(error);
	process.exitCode = 1;
} finally {
	rmSync(temporary, { recursive: true, force: true });
	if (!values.list) saveReport(resolve(values.output), report, process.env.GITHUB_STEP_SUMMARY);
	else if (report.error) console.error(report.error);
}
if (report.results.some(({ status }) => status === 'failed')) process.exitCode = 1;
