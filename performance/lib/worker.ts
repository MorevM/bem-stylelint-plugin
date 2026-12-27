import { parentPort, workerData } from 'node:worker_threads';
import { isError } from '@morev/utils';
import { measurement } from './measurement.ts';
import type { BatchRequest, BatchResponse, WorkerInput } from './measure.ts';

const port = parentPort;
if (!port) throw new Error('Measurements require a worker thread.');
const { row, revision, fixtures }: WorkerInput = workerData;
const task = measurement(row, revision, fixtures);

async function batch(iterations: number) {
	const results = [];
	const start = performance.now();
	// eslint-disable-next-line no-await-in-loop -- The batch measures sequential calls in one warmed isolate.
	for (let i = 0; i < iterations; i++) results.push(await task.run());
	const duration = (performance.now() - start) / iterations;
	// eslint-disable-next-line no-await-in-loop -- Autofix checks share the isolate and run outside the timed batch.
	for (const result of results) await task.verify(result);
	return duration;
}

port.on('message', async ({ iterations, warmups }: BatchRequest) => {
	try {
		// eslint-disable-next-line no-await-in-loop -- Each warm-up must finish before the measured batch.
		for (let i = 0; i < warmups; i++) await batch(iterations);
		port.postMessage({ duration: await batch(iterations) } satisfies BatchResponse, []);
	} catch (error) {
		port.postMessage({ error: isError(error) ? error.message : String(error) } satisfies BatchResponse, []);
	}
});
