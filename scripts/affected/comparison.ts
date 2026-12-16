import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { changedPaths, extractBase, git } from '../../performance/lib/repository.ts';
import { loadWorkloads } from '../../performance/lib/workloads.ts';

export async function comparison(temporary: string, ref = 'origin/master') {
	const base = git('merge-base', '--', ref, 'HEAD').trim();
	const headRoot = process.cwd();
	const baseRoot = extractBase(temporary, base);
	const baseSuite = existsSync(join(baseRoot, 'performance/fixtures')) ? 'performance' : 'benchmarks';
	const baseFixtures = join(baseRoot, baseSuite);
	const before = existsSync(join(baseFixtures, 'fixtures')) ? await loadWorkloads(baseRoot, baseSuite) : [];
	const workloads = await loadWorkloads(headRoot);
	return { base, headRoot, baseRoot, baseFixtures, before, workloads, paths: changedPaths(base) };
}
