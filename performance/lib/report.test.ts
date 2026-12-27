import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { arrayOfLength } from '@morev/utils';
import { confirmChanges, pairedStatistics, screenDirection } from './comparison.ts';
import { publishComment } from './pr-comment.ts';
import { markdownReport } from './report-tables.ts';
import { saveReport } from './report.ts';
import { readJson } from './workloads.ts';
import type { WorkflowRun } from './pr-comment.ts';
import type { MeasurementResult, Protocol, Report, RevisionLabel } from './report-types.ts';

const protocol = readJson<Protocol>('performance/protocol.json');

function commentRun() {
	const run: WorkflowRun = {
		id: 42, run_number: 4, run_attempt: 2, conclusion: 'success', head_sha: 'abc123456',
		head_branch: 'feature', head_repository: { id: 2, owner: { login: 'contributor' } },
		created_at: '2026-03-10', pull_requests: [], html_url: 'https://github.com/owner/repo/actions/runs/42',
	};
	const context = { repo: { owner: 'owner', repo: 'repo' }, payload: { workflow_run: run, repository: { id: 1 } } };
	const github = {
		paginate: Object.assign(vi.fn(), { iterator: vi.fn().mockReturnValue([{ data: [] }]) }),
		rest: { issues: { createComment: vi.fn(), listComments: vi.fn() }, pulls: { list: vi.fn() } },
	};
	return { run, github, context, core: { warning: vi.fn() } };
}

describe('Performance reporting', () => {
	let directory: string;
	let file: string;

	beforeEach(() => {
		directory = mkdtempSync(join(tmpdir(), 'performance-report-'));
		file = join(directory, 'report.json');
	});

	afterEach(() => {
		vi.restoreAllMocks();
		rmSync(directory, { recursive: true, force: true });
	});

	it('Prints aligned medians in the terminal and preserves the ranges and statuses in the report', () => {
		const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
		const results: MeasurementResult[] = [
			{ id: 'order/flat/stress/fix', status: 'compared', samples: { base: [3, 5, 1], candidate: [6, 2, 4] } },
			{ id: 'selector-pattern/stress/lint', status: 'compared', samples: { base: [3], candidate: [7] } },
			{ id: 'project/warm', status: 'not comparable', samples: { base: [], candidate: [10] } },
			{ id: 'project/cli', status: 'failed', samples: { base: [], candidate: [] } },
		];
		const ruleSources: Report['ruleSources'] = { 'order': 'unchanged', 'selector-pattern': 'changed' };
		const report: Report = { base: 'base', candidate: 'head', dirty: [], results, ruleSources, protocol };
		saveReport(file, report, join(directory, 'summary.md'));
		const consoleText = stripVTControlCharacters(String(output.mock.calls[0]?.[0]));

		expect(consoleText).toMatch(/Project.+Rules/su);
		expect(consoleText).toContain('order · code unchanged');
		expect(consoleText).toMatch(/flat \/ stress\s+fix\s+3\.00\s+4\.00\s+\+3\.00 ms \(\+100\.00%\)/u);
		expect(consoleText).not.toContain('|');
		expect(consoleText).toContain('\n\nselector-pattern · code changed');
		expect(readJson<Report>(file).results[0]?.statistics?.base).toStrictEqual({ median: 3, min: 1, max: 5 });

		const summary = readFileSync(join(directory, 'summary.md'), 'utf8');

		expect(summary).toContain('| warm | — | 10.00 | No baseline |');
		expect(summary).toContain('| cli | — | — | Failed |');
		expect(summary).toContain('| &nbsp; |  |  |  |  |  |\n| selector-pattern · **code changed**');
		expect(summary).toContain('| order · code unchanged | flat / stress | fix | 3.00 | 4.00 | +3.00 ms (+100.00%) |');
	});

	it('Keeps an empty or failed run readable without echoing raw error text into Markdown', () => {
		expect(markdownReport({ results: [] })).toBe('No workloads measured.');
		expect(markdownReport({ results: [], error: '@someone' })).toMatch(/^Performance comparison failed\.(?!.*@someone)/su);
		expect(markdownReport({ results: [{ id: 'order/unsafe|cell/lint', status: 'failed' }] }))
			.toContain('<code>unsafe&#124;cell</code>');
	});

	it('Publishes tables to the fork PR that triggered the run, including after its head advances', async () => {
		const { github, context, core } = commentRun();
		github.paginate.mockResolvedValue([
			{ number: 7, head: { repo: { id: 2 }, ref: 'feature', sha: 'new-head' }, created_at: '2026-03-09' },
			{ number: 9, head: { repo: { id: 2 }, ref: 'feature' }, created_at: '2026-03-11' },
		]);
		writeFileSync(file, JSON.stringify({ results: [{ id: 'project/warm', status: 'failed' }] }));
		await publishComment(github, context, core, file);
		const [comment] = github.rest.issues.createComment.mock.calls[0];

		expect(comment.issue_number).toBe(7);
		expect(comment.body).toContain('| warm | — | — | Failed |');
		expect(comment.body).toContain('actions/runs/42/attempts/2');
	});

	it('Links a run with a missing artifact and skips a duplicate publication of the same attempt', async () => {
		const { run, github, context, core } = commentRun();
		run.pull_requests = [
			{ number: 8, base: { repo: { id: 1 } } },
		];
		await publishComment(github, context, core);
		const [{ body }] = github.rest.issues.createComment.mock.calls[0];

		expect(body).toContain('No measurement report was available.');

		github.paginate.iterator.mockReturnValue([{ data: [{ user: { login: 'github-actions[bot]' }, body }] }]);
		await publishComment(github, context, core);

		expect(github.rest.issues.createComment).toHaveBeenCalledTimes(1);
	});
});

describe('Paired comparisons', () => {
	it('Keeps a noisy paired delta neutral and requires both practical thresholds', () => {
		const samples = { base: [1, 2, 9], candidate: [8, 1, 8] };
		const stats = pairedStatistics(samples, 'compared', protocol);

		expect(stats.delta).toBe(-1);
		expect(stats.percent).toBeCloseTo(-100 / 9);
		expect(screenDirection(samples, protocol)).toBe(0);
		expect(screenDirection({ base: [1, 1], candidate: [1.5, 1.5] }, protocol)).toBe(0);
		expect(screenDirection({ base: [100, 100], candidate: [105, 105] }, protocol)).toBe(0);
	});

	it('Shows unanimous sub-millisecond changes as observations when their median exceeds 10%', () => {
		const base = arrayOfLength(8, () => 2);
		const deltas = [0.1, 0.4, 0.5, 0.6, 0.8, 1.1, 1.2, 1.3];
		const row = (changes: number[]) => {
			const samples = { base, candidate: base.map((value, i) => value + changes[i]) };

			expect(screenDirection(samples, protocol)).toBe(0);

			return {
				id: 'rule/stress/lint', status: 'compared' as const, samples,
				statistics: pairedStatistics(samples, 'compared', protocol),
			};
		};
		const summary = markdownReport({ results: [row(deltas), row(deltas.map((value) => -value))] });

		expect(summary).toContain('8/8 pairs took longer |');
		expect(summary).toContain('8/8 pairs took less time |');
		expect(row([0, ...deltas.slice(1)]).statistics.unanimousPairs).toBeUndefined();
		expect(row([-0.1, ...deltas.slice(1)]).statistics.unanimousPairs).toBeUndefined();
		expect(row(base.map(() => 0.1)).statistics.unanimousPairs).toBeUndefined();
	});

	it('Requires 75% of each launch order to confirm a change in 15 fresh pairs', () => {
		const base = arrayOfLength(15, () => 10);
		const first: RevisionLabel[] = base.map((_, i) => i % 2 ? 'candidate' : 'base');
		const cases: Array<[1 | -1, number, number]> = [[1, 6, 6], [-1, 6, 6], [1, 8, 4], [-1, 5, 7], [1, 6, 5]];
		const results: MeasurementResult[] = cases.map(([direction, baseHits, candidateHits]) => {
			const candidate = base.map((value, i) => {
				const hits = first[i] === 'base' ? baseHits : candidateHits;
				return value + direction * (Math.floor(i / 2) < hits ? 2 : 1);
			});
			const samples = { base, candidate };
			return {
				id: 'order/stress/lint', status: 'compared', samples, confirmation: { direction, samples, first },
				statistics: pairedStatistics(samples, 'compared', protocol),
			};
		});
		const neutral: MeasurementResult[] = arrayOfLength(50, (index) => ({
			id: `neutral/${index}`, status: 'compared', samples: { base: [], candidate: [] },
		}));
		confirmChanges([...results, ...neutral], protocol);

		expect(results.map(({ verdict }) => verdict)).toStrictEqual(['slower', 'faster', undefined, undefined, undefined]);
		expect(results.map(({ confirmation }) => confirmation?.hits)).toStrictEqual([12, 12, 12, 12, 11]);
		expect(results[0]?.confirmation?.adjustedProbability).toBeGreaterThan(0.05);

		const summary = markdownReport({ results });

		expect(summary).toContain('12/15 pairs · slower**');
		expect(summary).toContain('12/15 pairs · faster**');
		expect(summary).toContain('12/15 pairs (base first 8/8, candidate first 4/7) |');
		expect(summary).toContain('12/15 pairs (base first 5/8, candidate first 7/7) |');
	});
});
