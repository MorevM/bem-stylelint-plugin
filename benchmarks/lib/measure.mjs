import { once } from 'node:events';
import { cpSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { readJson } from './workloads.mjs';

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
	return { cwd, rules, fixable, configFile: join(cwd, 'stylelint.config.json') };
}

export async function measure(row, revisions, expectations, protocol, noBaseline) {
	const samples = { base: [], candidate: [] };
	const result = { id: row.id, samples, status: noBaseline ? 'not comparable' : 'compared' };
	if (noBaseline) result.reason = noBaseline;
	let current;
	const workers = {};
	try {
		const labels = noBaseline ? ['candidate'] : ['base', 'candidate'];
		for (let round = 0; round < protocol.warmups + protocol.samples; round++) {
			for (const label of round % 2 ? labels.toReversed() : labels) {
				current = label;
				workers[label] ??= new Worker(new URL('./worker.mjs', import.meta.url), {
					workerData: { ...expectations[label], revision: revisions[label] },
				});
				const worker = workers[label];
				const response = once(worker, 'message');
				worker.postMessage('run', []);
				// eslint-disable-next-line no-await-in-loop -- Running versions together would bias their timings.
				const [{ duration, error }] = await response;
				if (error) throw new Error(error);
				if (round >= protocol.warmups) samples[label].push(duration);
			}
		}
	} catch (error) {
		result.status = 'failed';
		result.reason = `${current}: ${error.message}`;
	} finally {
		await Promise.all(Object.values(workers).map((worker) => worker.terminate()));
	}
	return result;
}
