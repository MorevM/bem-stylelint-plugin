import { once } from 'node:events';
import { cpSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { arrayOfLength, arrayShuffle, isError } from '@morev/utils';
import { screenDirection } from './comparison.ts';
import { readJson } from './workloads.ts';
import type { Rule } from 'stylelint';
import type { MeasurementResult, Protocol, RevisionLabel, Samples } from './report-types.ts';
import type { Workload } from './workloads.ts';

/**
 * Files and expected diagnostics for one revision of a workload.
 */
type Expectation = {
	/**
	 * Input paths and expected results from the matching manifest.
	 */
	row: Workload;

	/**
	 * Root containing project and fixture files for this revision.
	 */
	fixtures: string;
};

/**
 * The runner uses only registration metadata from a dynamically loaded plugin.
 */
type LoadedRule = {
	/**
	 * Qualified Stylelint identifier.
	 */
	ruleName: string;

	/**
	 * Rule implementation with its fixability declaration.
	 */
	rule: Rule;
};

/**
 * Isolated installation of a built plugin.
 */
type Revision = Awaited<ReturnType<typeof prepareRevision>>;

/**
 * Initial state passed once to a new measurement worker.
 */
type WorkerInput = Expectation & {
	/**
	 * Plugin installation under test.
	 */
	revision: Revision;
};

/**
 * A single request for a timed batch.
 */
type BatchRequest = {
	/**
	 * Calls to average for this sample.
	 */
	iterations: number;

	/**
	 * Untimed batches before sampling.
	 */
	warmups: number;
};

/**
 * Average time in milliseconds or the failure observed by the worker.
 */
type BatchResponse = {
	/**
	 * Elapsed milliseconds per iteration, excluding verification.
	 */
	duration: number;
} | {
	/**
	 * Failure details for the parent runner.
	 */
	error: string;
};

function firstInPair(count: number) {
	const revisions = arrayShuffle<RevisionLabel>(['base', 'candidate']);
	return arrayShuffle(arrayOfLength(count, (i) => revisions[i % 2]));
}

export async function prepareRevision(
	root: string, directory: string, fixtures: string, label: RevisionLabel, dist = join(root, 'dist'),
) {
	const manifest = readJson<{ name: string; dependencies: Record<string, string> }>(join(root, 'package.json'));
	const cwd = join(directory, `${label}-project`);
	cpSync(join(fixtures, 'project'), cwd, { recursive: true });
	cpSync(join(fixtures, 'fixtures'), join(cwd, 'fixtures'), { recursive: true });

	const modules = join(cwd, 'node_modules');
	const installed = join(modules, manifest.name);
	mkdirSync(installed, { recursive: true });
	cpSync(join(root, 'package.json'), join(installed, 'package.json'));
	cpSync(dist, join(installed, 'dist'), { recursive: true });
	for (const name of [...Object.keys(manifest.dependencies), 'stylelint', 'postcss-scss']) {
		const isShared = name === 'stylelint' || name === 'postcss-scss';
		const target = join(modules, name);
		mkdirSync(dirname(target), { recursive: true });
		symlinkSync(join(isShared ? process.cwd() : root, 'node_modules', name), target, 'dir');
	}
	const plugin = join(installed, 'dist/index.js');
	const { default: plugins }: { default: LoadedRule[] } = await import(pathToFileURL(plugin).href);
	const rules = plugins.map(({ ruleName }) => ruleName);
	const fixable = plugins.filter(({ rule }) => rule.meta?.fixable).map(({ ruleName }) => ruleName);
	return { cwd, rules, fixable };
}

export async function measure(
	row: Workload,
	revisions: Record<RevisionLabel, Revision>,
	expectations: Record<RevisionLabel, Expectation>,
	protocol: Protocol,
	baselineIssue?: string,
) {
	const samples: Samples = { base: [], candidate: [] };
	const result: MeasurementResult = { id: row.id, samples, status: baselineIssue ? 'not comparable' : 'compared' };
	if (baselineIssue) result.reason = baselineIssue;
	const workers = new Map<RevisionLabel, Worker>();
	let current: RevisionLabel | undefined;
	async function batch(label: RevisionLabel, iterations: number, warmups = 0) {
		current = label;
		let worker = workers.get(label);
		if (!worker) {
			worker = new Worker(new URL('./worker.ts', import.meta.url), {
				workerData: { ...expectations[label], revision: revisions[label] } satisfies WorkerInput,
			});
			workers.set(label, worker);
		}
		const response = once(worker, 'message');
		worker.postMessage({ iterations, warmups } satisfies BatchRequest, []);
		const [message] = await response as [BatchResponse];
		if ('error' in message) throw new Error(message.error);
		return message.duration;
	}
	async function closeWorkers() {
		await Promise.all([...workers.values()].map((worker) => worker.terminate()));
		workers.clear();
	}
	async function series(target: Samples, iterations: number, count: number, useFreshWorkers: boolean) {
		const starts = baselineIssue ? arrayOfLength<RevisionLabel>(count, () => 'candidate') : firstInPair(count);
		for (const first of starts) {
			const order: RevisionLabel[] = baselineIssue ? [first] : [first, first === 'base' ? 'candidate' : 'base'];
			for (const label of order) {
				// eslint-disable-next-line no-await-in-loop -- Paired revisions take turns on the same runner.
				target[label].push(await batch(label, iterations, useFreshWorkers ? protocol.warmups : 0));
			}
			// eslint-disable-next-line no-await-in-loop -- Each confirmation pair gets independent isolates.
			if (useFreshWorkers) await closeWorkers();
		}
		return starts;
	}
	try {
		const labels: RevisionLabel[] = baselineIssue ? ['candidate'] : arrayShuffle<RevisionLabel>(['base', 'candidate']);
		const pilot = [];
		for (const label of labels) {
			// eslint-disable-next-line no-await-in-loop -- A common batch size is calibrated without overlapping revisions.
			pilot.push(await batch(label, 1, protocol.warmups));
		}
		const batchSize = Math.ceil(protocol.batchTargetMs / Math.max(...pilot));
		result.iterations = row.mode === 'cli' ? 1 : Math.max(1, Math.min(64, batchSize));
		result.first = await series(samples, result.iterations, protocol.samples, false);
		await closeWorkers();
		const direction = !baselineIssue && screenDirection(samples, protocol);
		if (direction) {
			const fresh: Samples = { base: [], candidate: [] };
			const first = await series(fresh, result.iterations, protocol.confirmationPairs, true);
			result.confirmation = { direction, samples: fresh, first };
		}
	} catch (error) {
		result.status = 'failed';
		result.reason = `${current ?? 'runner'}: ${isError(error) ? error.message : String(error)}`;
	} finally {
		await closeWorkers();
	}
	return result;
}

export type { BatchRequest, BatchResponse, Revision, WorkerInput };
