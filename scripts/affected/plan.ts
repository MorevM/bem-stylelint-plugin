import { arraysUnion } from '@morev/utils';
import { analyzeChanges } from '../../performance/lib/select.ts';
import { testFile } from '../project.ts';
import { dependencies } from './dependencies.ts';
import type { SelectionContext } from './types.ts';

const compare = (a: string, b: string) => a.localeCompare(b, 'en');
const ruleDirectory = /^src\/rules\/([^/]+)\//u;

/**
 * Result that can be printed or executed by the affected-test command.
 */
export type AffectedPlan = Awaited<ReturnType<typeof plan>>;

export async function plan(context: SelectionContext & { base?: string }, isExplicit = false) {
	const { paths, headRoot, workloads } = context;
	const graph = dependencies(headRoot);
	const tests = graph.paths.filter((path) => testFile.test(path));
	const sources = paths.filter((path) => !testFile.test(path) && /\.[cm]?[jt]s$/u.test(path));
	const related = graph.dependents(paths);
	const rules = new Map<string, string[]>();
	const include = (rule: string, files: string[]) => {
		rules.set(rule, arraysUnion(rules.get(rule) ?? [], files).sort(compare));
	};
	for (const source of sources) {
		for (const path of graph.dependents([source])) {
			const rule = ruleDirectory.exec(path)?.[1];
			if (rule && !testFile.test(path)) include(rule, [source]);
		}
	}

	const { selection, runtime, reasons } = await analyzeChanges({
		...context, fileRules: isExplicit ? rules : undefined,
	});
	for (const [rule, files] of runtime) include(rule, files);

	if (reasons.rules.length) {
		for (const { rule } of workloads) {
			if (rule !== 'project') include(rule, reasons.rules);
		}
	}
	const shouldTypecheck = Boolean(reasons.typecheck.length
		|| related.has('src/create-define-rules/create-define-rules.ts')
		|| sources.some((path) => /(?:^|[./])(?:d|schema|types)\.ts$/u.test(path)));

	// Integration tests can import another rule through #rules while living in their own rule's directory.
	const entries = [...rules.keys()].map((name) => `src/rules/${name}/${name}.ts`);
	const integrations = graph.dependents(entries);
	const selected = tests.filter((path) => {
		if (reasons.tests.length || related.has(path) || integrations.has(path)) return true;
		const rule = ruleDirectory.exec(path)?.[1];
		if (rule && rules.has(rule)) return true;
		if (path === 'performance/lib/messages.test.ts' || path === 'performance/lib/workloads.test.ts') {
			return rules.size > 0 || paths.some((file) => /^performance\/(?:fixtures|project)\//u.test(file));
		}
		if (path.startsWith('scripts/release/')) return paths.includes('CHANGELOG.md');
		return false;
	});
	return {
		base: context.base, paths,
		rules: Object.fromEntries([...rules].sort(([a], [b]) => compare(a, b))),
		tests: selected, typecheck: shouldTypecheck, package: reasons.package.length > 0,
		scenarios: [...selection.keys()].sort(compare), reasons,
	};
}
