import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrayUnique, deepEqual, isError } from '@morev/utils';
import { transformSync } from 'esbuild';
import { affectedRules } from '../../scripts/affected/runtime.ts';
import { changeScope } from '../../scripts/affected/scope.ts';
import type { RuleSource, SelectableWorkload, SelectionContext } from '../../scripts/affected/types.ts';

const isDocumentation = (path: string) => path.startsWith('docs/') || path.endsWith('.md');
const isTest = (path: string) => /(?:^|\/)(?:__snapshots__|__tests__)\/|\.(?:spec|test)\.[cm]?[jt]sx?$/u.test(path)
	|| path.startsWith('src/modules/test-utils/') || path.startsWith('scripts/package-consumer/');
const isInfrastructure = (path: string) => path.startsWith('performance/')
	|| ['.github/workflows/performance.yaml', 'scripts/affected/comparison.ts',
		'scripts/affected/runtime.ts', 'scripts/affected/scope.ts'].includes(path);

function runtimeSource(root: string | undefined, path: string) {
	if (!root) return '';
	const file = join(root, path);
	if (!existsSync(file)) return '';
	return transformSync(readFileSync(file, 'utf8'), {
		loader: 'ts', minifyWhitespace: true, legalComments: 'none',
	}).code;
}

export async function selectChanged(context: SelectionContext) {
	const { selection } = await analyzeChanges(context);
	return selection;
}

export async function analyzeChanges(context: SelectionContext) {
	const { baseRoot, headRoot, paths, before, workloads, fileRules } = context;
	const { reasons, include } = changeScope(context);
	const selection = new Map<string, string[]>();
	const select = (row: SelectableWorkload, reason: string) => {
		selection.set(row.id, arrayUnique([...(selection.get(row.id) ?? []), reason]));
	};
	const previous = new Map(before.map((row) => [row.id, row]));
	const source: string[] = [];
	for (const path of paths) {
		if (isDocumentation(path) || isTest(path) || path.endsWith('.d.ts')) continue;
		if (path.startsWith('performance/fixtures/') || path.startsWith('performance/project/')) {
			for (const row of workloads) {
				const prior = previous.get(row.id);
				if (path === row.manifest && !deepEqual(row, prior)) select(row, path);
				if (row.files.includes(path) || prior?.files.includes(path)) select(row, path);
			}
		} else if (isInfrastructure(path)) {
			include(path, ['scenarios']);
		} else if (path.startsWith('src/') && /\.[cm]?[jt]s$/u.test(path)) {
			if (fileRules) {
				if (path === 'src/index.ts' || path === 'src/rules/index.ts') include(`shared entry: ${path}`);
				continue;
			}
			try {
				const base = runtimeSource(baseRoot, path);
				const head = runtimeSource(headRoot, path);
				if (base === head) continue;
				if (/\b(?:import|require)\((?!["'])/u.test(base + head)) {
					include(`dynamic runtime dependency in ${path}`);
					continue;
				}
			} catch (error) {
				include(`could not inspect ${path}: ${isError(error) ? error.message : String(error)}`);
				continue;
			}
			if (path.startsWith('src/rules/') || path.startsWith('src/modules/')) source.push(path);
			else include(`shared package entry or build input: ${path}`);
		} else if (path.startsWith('src/')) {
			include(`unclassified runtime input: ${path}`);
		} else if (!path.includes('/') && /\.[cm]?[jt]sx?$/u.test(path)
			&& !/^(?:eslint|stylelint|tsdown|vitest)\./u.test(path)) {
			include(`unclassified runtime input: ${path}`);
		}
	}

	let runtime: Map<string, string[]> = fileRules ?? new Map();
	if (source.length && !reasons.rules.length) {
		try {
			if (!baseRoot) throw new Error('No comparison base');
			runtime = await affectedRules(baseRoot, headRoot, source);
		} catch (error) {
			include(`could not narrow runtime dependencies: ${isError(error) ? error.message : String(error)}`);
		}
	}
	const known = new Set([...workloads, ...before].map(({ rule }) => rule));
	for (const [rule, files] of runtime) {
		if (!known.has(rule)) include(`no benchmark entry for ${rule}`, ['scenarios']);
		for (const row of workloads) {
			const projectRules = [...row.rules ?? [], ...previous.get(row.id)?.rules ?? []];
			if (row.rule === rule || projectRules.includes(`@morev/bem/${rule}`)) {
				select(row, `${rule} uses changed runtime code: ${files.join(', ')}`);
			}
		}
	}
	for (const reason of reasons.scenarios) {
		for (const row of workloads) select(row, reason);
	}
	return { selection, runtime, reasons };
}

export function selectPullRequest(
	workloads: Array<Pick<SelectableWorkload, 'id' | 'rule'>>, ruleSources?: Record<string, RuleSource>,
) {
	const selection = new Map<string, string[]>();
	for (const { id, rule } of workloads) {
		if (rule === 'project') selection.set(id, ['project comparison for every pull request']);
		else if (ruleSources?.[rule] === 'changed') selection.set(id, ['rule runtime code changed']);
	}
	return selection;
}
