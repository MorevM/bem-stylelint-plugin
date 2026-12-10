import { once } from 'node:events';
import { cpSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { arrayOfLength, arrayShuffle } from '@morev/utils';
import { screenDirection } from './comparison.mjs';
import { readJson } from './workloads.mjs';

function firstInPair(count) {
	const revisions = arrayShuffle(['base', 'candidate']);
	return arrayShuffle(arrayOfLength(count, (i) => revisions[i % 2]));
}

export async function prepareRevision(root, directory, fixtures, label) {
	const manifest = readJson(join(root, 'package.json'));
	const cwd = join(directory, `${label}-project`);
	cpSync(join(fixtures, 'project'), cwd, { recursive: true });
	cpSync(join(fixtures, 'fixtures'), join(cwd, 'fixtures'), { recursive: true });

	const modules = join(cwd, 'node_modules');
	const installed = join(modules, manifest.name);
	mkdirSync(installed, { recursive: true });
	cpSync(join(root, 'package.json'), join(installed, 'package.json'));
	cpSync(join(root, 'dist'), join(installed, 'dist'), { recursive: true });
	for (const name of [...Object.keys(manifest.dependencies), 'stylelint', 'postcss-scss']) {
		const isShared = name === 'stylelint' || name === 'postcss-scss';
		const target = join(modules, name);
		mkdirSync(dirname(target), { recursive: true });
		symlinkSync(join(isShared ? process.cwd() : root, 'node_modules', name), target, 'dir');
	}
	const plugin = join(installed, 'dist/index.js');
	const { default: plugins } = await import(pathToFileURL(plugin));
	const rules = plugins.map(({ ruleName }) => ruleName);
	const fixable = plugins.filter(({ rule }) => rule.meta?.fixable).map(({ ruleName }) => ruleName);
	return { cwd, rules, fixable };
}

export async function measure(row, revisions, expectations, protocol, noBaseline) {
	const samples = { base: [], candidate: [] };
	const result = { id: row.id, samples, status: noBaseline ? 'not comparable' : 'compared' };
	if (noBaseline) result.reason = noBaseline;
	const workers = new Map();
	let current;
	async function batch(label, iterations, warmups = 0) {
		current = label;
		if (!workers.has(label)) {
			workers.set(label, new Worker(new URL('./worker.mjs', import.meta.url), {
				workerData: { ...expectations[label], revision: revisions[label] },
			}));
		}
		const worker = workers.get(label);
		const response = once(worker, 'message');
		worker.postMessage({ iterations, warmups }, []);
		const [{ duration, error }] = await response;
		if (error) throw new Error(error);
		return duration;
	}
	async function closeWorkers() {
		await Promise.all([...workers.values()].map((worker) => worker.terminate()));
		workers.clear();
	}
	async function series(target, count, fresh) {
		target.first = noBaseline ? arrayOfLength(count, () => 'candidate') : firstInPair(count);
		for (const first of target.first) {
			const order = noBaseline ? [first] : [first, first === 'base' ? 'candidate' : 'base'];
			for (const label of order) {
				// eslint-disable-next-line no-await-in-loop -- Paired revisions take turns on the same runner.
				target.samples[label].push(await batch(label, result.iterations, fresh ? protocol.warmups : 0));
			}
			// eslint-disable-next-line no-await-in-loop -- Each confirmation pair gets independent isolates.
			if (fresh) await closeWorkers();
		}
	}
	try {
		const labels = noBaseline ? ['candidate'] : arrayShuffle(['base', 'candidate']);
		const pilot = [];
		for (const label of labels) {
			// eslint-disable-next-line no-await-in-loop -- A common batch size is calibrated without overlapping revisions.
			pilot.push(await batch(label, 1, protocol.warmups));
		}
		const batchSize = Math.ceil(protocol.batchTargetMs / Math.max(...pilot));
		result.iterations = row.mode === 'cli' ? 1 : Math.max(1, Math.min(64, batchSize));
		await series(result, protocol.samples, false);
		await closeWorkers();
		const direction = !noBaseline && screenDirection(samples, protocol);
		if (direction) {
			const confirmation = { direction, samples: { base: [], candidate: [] } };
			await series(confirmation, protocol.confirmationPairs, true);
			result.confirmation = confirmation;
		}
	} catch (error) {
		result.status = 'failed';
		result.reason = `${current}: ${error.message}`;
	} finally {
		await closeWorkers();
	}
	return result;
}
