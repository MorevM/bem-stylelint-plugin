import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { arraysIntersection, arraysUnion, deepEqual, fileExtension, isError } from '@morev/utils';
import { build } from 'esbuild';
import ts from 'typescript';
import type { RuleRuntime } from './types.ts';

const registry = 'src/rules/index.ts';

/**
 * One public export and its entry point in the rule registry.
 */
type RuleEntry = {
	/**
	 * Path relative to the repository root.
	 */
	path: string;

	/**
	 * Export name used by the registry.
	 */
	name: string;
};

function ruleEntries(root: string) {
	const source = ts.createSourceFile(registry, readFileSync(join(root, registry), 'utf8'), ts.ScriptTarget.Latest);
	const entries = new Map<string, RuleEntry>();
	for (const statement of source.statements) {
		if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
		if (!ts.isExportDeclaration(statement) || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
			throw new Error(`unrecognized rule registration in ${registry}`);
		}
		const exports = statement.exportClause.elements.filter((item) => !item.isTypeOnly);
		for (const specifier of exports) {
			if (specifier.propertyName?.text !== 'default' || !statement.moduleSpecifier) {
				throw new Error(`unrecognized rule export in ${registry}`);
			}
			if (!ts.isStringLiteral(statement.moduleSpecifier)) throw new Error(`unrecognized rule export in ${registry}`);
			const file = statement.moduleSpecifier.text;
			const path = join('src/rules', fileExtension(file) === 'ts' ? file : `${file}.ts`);
			entries.set(basename(path, '.ts'), { path, name: specifier.name.text });
		}
	}
	return entries;
}

// Compare the code retained for each rule after resolving aliases and tree-shaking named re-exports.
// Keep input paths as well so a moved implementation remains visible even when its bytes are identical.
async function runtimeBundle(root: string, entry: RuleEntry, external: string[] = []) {
	const result = await build({
		absWorkingDir: root, entryPoints: [entry.path], external, bundle: true, treeShaking: true,
		format: 'esm', platform: 'node', packages: 'external', write: false, metafile: true,
		minifyWhitespace: true, legalComments: 'none', logLevel: 'silent',
	});
	const output = Object.values(result.metafile.outputs)[0];
	if (!output || !result.outputFiles[0]) throw new Error(`No bundle output for ${entry.path}`);
	if (output.imports.some(({ path }) => path.startsWith('#'))) throw new Error('unresolved runtime alias');
	if (/\b(?:import|require)\((?!["'])/u.test(result.outputFiles[0].text)) {
		throw new Error(`dynamic runtime dependency in ${entry.path}`);
	}
	const inputs = Object.keys(output.inputs)
		.filter((file) => output.inputs[file].bytesInOutput > 0)
		.sort((a, b) => a.localeCompare(b, 'en'));
	return { code: result.outputFiles[0].hash, inputs, name: entry.name };
}

export async function compareRuleSources(baseRoot: string, headRoot: string): Promise<Map<string, RuleRuntime>> {
	const base = ruleEntries(baseRoot);
	const head = ruleEntries(headRoot);
	const rules = arraysUnion([...base.keys()], [...head.keys()]);
	const changes = await Promise.all(rules.map(async (name): Promise<[string, RuleRuntime]> => {
		try {
			const baseEntry = base.get(name);
			const headEntry = head.get(name);
			const [before, after] = await Promise.all([
				baseEntry && runtimeBundle(baseRoot, baseEntry),
				headEntry && runtimeBundle(headRoot, headEntry),
			]);
			const source = before?.code === after?.code ? 'unchanged' : 'changed';
			const inputs = deepEqual(before, after) ? [] : arraysUnion(before?.inputs ?? [], after?.inputs ?? []);
			return [name, { source, inputs }];
		} catch (error) {
			return [name, { source: 'unknown', error: isError(error) ? error.message : String(error) }];
		}
	}));
	return new Map(changes);
}

export async function affectedRules(baseRoot: string, headRoot: string, paths: string[]) {
	// Registration and consumer helpers can execute outside any individual rule.
	const [basePlugin, headPlugin] = await Promise.all([baseRoot, headRoot].map((root) =>
		runtimeBundle(root, { path: 'src/index.ts', name: 'plugin' }, [join(root, registry)])));
	if (!deepEqual(basePlugin, headPlugin)) throw new Error('shared plugin entry changed');
	const affected = new Map<string, string[]>();
	for (const [name, { inputs, error }] of await compareRuleSources(baseRoot, headRoot)) {
		if (error) throw new Error(error);
		if (!inputs?.length) continue;
		const reasons = arraysIntersection(paths, inputs);
		affected.set(name, reasons.length ? reasons : paths);
	}
	return affected;
}
