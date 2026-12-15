import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { arrayUnique, deepEqual, fileExtension } from '@morev/utils';
import { build, transformSync } from 'esbuild';
import ts from 'typescript';

const registry = 'src/rules/index.ts';
const isDocumentation = (path) => path.startsWith('docs/') || path.endsWith('.md');
const isTest = (path) => /(?:^|\/)(?:__snapshots__|__tests__)\/|\.(?:spec|test)\.[cm]?[jt]sx?$/u.test(path)
	|| path.startsWith('src/modules/test-utils/') || path.startsWith('scripts/package-consumer/');
const isInfrastructure = (path) => path.startsWith('performance/') || path.startsWith('scripts/')
	|| ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', '.github/workflows/performance.yaml'].includes(path)
	|| /^(?:tsconfig|tsdown)\./u.test(path);

function runtimeSource(root, path) {
	const file = join(root, path);
	if (!existsSync(file)) return '';
	return transformSync(readFileSync(file, 'utf8'), {
		loader: 'ts', minifyWhitespace: true, legalComments: 'none',
	}).code;
}

function ruleEntries(root) {
	const source = ts.createSourceFile(registry, readFileSync(join(root, registry), 'utf8'), ts.ScriptTarget.Latest);
	const entries = new Map();
	for (const statement of source.statements) {
		if (statement.isTypeOnly) continue;
		if (!ts.isExportDeclaration(statement) || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
			throw new Error(`unrecognized rule registration in ${registry}`);
		}
		const exports = statement.exportClause.elements.filter((item) => !item.isTypeOnly);
		for (const specifier of exports) {
			if (specifier.propertyName?.text !== 'default' || !statement.moduleSpecifier) {
				throw new Error(`unrecognized rule export in ${registry}`);
			}
			const file = statement.moduleSpecifier.text;
			const path = join('src/rules', fileExtension(file) === 'ts' ? file : `${file}.ts`);
			entries.set(basename(path, '.ts'), { path, name: specifier.name.text });
		}
	}
	return entries;
}

// Compare the code retained for each rule after resolving aliases and tree-shaking named re-exports.
// Keep input paths as well so a moved implementation remains visible even when its bytes are identical.
async function runtimeBundle(root, entry, external = []) {
	const result = await build({
		absWorkingDir: root, entryPoints: [entry.path], external, bundle: true, treeShaking: true,
		format: 'esm', platform: 'node', packages: 'external', write: false, metafile: true,
		minifyWhitespace: true, legalComments: 'none', logLevel: 'silent',
	});
	const output = Object.values(result.metafile.outputs)[0];
	if (output.imports.some(({ path }) => path.startsWith('#'))) throw new Error('unresolved runtime alias');
	if (/\b(?:import|require)\((?!["'])/u.test(result.outputFiles[0].text)) {
		throw new Error(`dynamic runtime dependency in ${entry.path}`);
	}
	const inputs = Object.keys(output.inputs)
		.filter((file) => output.inputs[file].bytesInOutput > 0)
		.sort((a, b) => a.localeCompare(b, 'en'));
	return { code: result.outputFiles[0].hash, inputs, name: entry.name };
}

async function compareRuleSources(baseRoot, headRoot) {
	const base = ruleEntries(baseRoot);
	const head = ruleEntries(headRoot);
	const rules = arrayUnique([...base.keys(), ...head.keys()]);
	const changes = await Promise.all(rules.map(async (name) => {
		try {
			const [before, after] = await Promise.all([
				base.has(name) && runtimeBundle(baseRoot, base.get(name)),
				head.has(name) && runtimeBundle(headRoot, head.get(name)),
			]);
			const source = before?.code === after?.code ? 'unchanged' : 'changed';
			const inputs = deepEqual(before, after) ? [] : arrayUnique([...before?.inputs ?? [], ...after?.inputs ?? []]);
			return [name, { source, inputs }];
		} catch (error) {
			return [name, { source: 'unknown', error: error.message }];
		}
	}));
	return new Map(changes);
}

async function affectedRules(baseRoot, headRoot, paths) {
	// Registration and consumer helpers can execute outside any individual rule.
	const [basePlugin, headPlugin] = await Promise.all([baseRoot, headRoot].map((root) =>
		runtimeBundle(root, { path: 'src/index.ts' }, [join(root, registry)])));
	if (!deepEqual(basePlugin, headPlugin)) throw new Error('shared plugin entry changed');
	const affected = new Map();
	for (const [name, { inputs, error }] of await compareRuleSources(baseRoot, headRoot)) {
		if (error) throw new Error(error);
		if (!inputs.length) continue;
		const reasons = paths.filter((path) => inputs.includes(path));
		affected.set(name, reasons.length ? reasons : paths);
	}
	return affected;
}

export async function selectChanged({ baseRoot, headRoot, paths, before, workloads }) {
	const reasons = new Map();
	const select = (row, reason) => reasons.set(row.id, arrayUnique([...(reasons.get(row.id) ?? []), reason]));
	const all = (reason) => new Map(workloads.map((row) => [row.id, [reason]]));
	const previous = new Map(before.map((row) => [row.id, row]));
	const source = [];
	for (const path of paths) {
		if (isDocumentation(path) || isTest(path) || path.endsWith('.d.ts')) continue;
		if (path.startsWith('performance/fixtures/') || path.startsWith('performance/project/')) {
			for (const row of workloads) {
				const prior = previous.get(row.id);
				if (path === row.manifest && !deepEqual(row, prior)) select(row, path);
				if (row.files.includes(path) || prior?.files.includes(path)) select(row, path);
			}
		} else if (path.startsWith('src/') && /\.[cm]?[jt]s$/u.test(path)) {
			try {
				const base = runtimeSource(baseRoot, path);
				const head = runtimeSource(headRoot, path);
				if (base === head) continue;
				if (/\b(?:import|require)\((?!["'])/u.test(base + head)) {
					return all(`dynamic runtime dependency in ${path}`);
				}
			} catch (error) {
				return all(`could not inspect ${path}: ${error.message}`);
			}
			if (path.startsWith('src/rules/') || path.startsWith('src/modules/')) source.push(path);
			else return all(`shared package entry or build input: ${path}`);
		} else if (isInfrastructure(path) || path.startsWith('src/')) {
			return all(`shared runtime or benchmark infrastructure: ${path}`);
		} else if (!path.startsWith('.') && /\.[cm]?[jt]sx?$/u.test(path) && !/^(?:eslint|stylelint|vitest)\./u.test(path)) {
			return all(`unclassified runtime input: ${path}`);
		}
	}
	if (!source.length) return reasons;
	try {
		const affected = await affectedRules(baseRoot, headRoot, source);
		const known = new Set([...workloads, ...before].map(({ rule }) => rule));
		for (const [rule, files] of affected) {
			if (!known.has(rule)) return all(`no benchmark entry for ${rule}`);
			for (const row of workloads) {
				const projectRules = [...row.rules ?? [], ...previous.get(row.id)?.rules ?? []];
				if (row.rule === rule || projectRules.includes(`@morev/bem/${rule}`)) {
					select(row, `${rule} uses changed runtime code: ${files.join(', ')}`);
				}
			}
		}
	} catch (error) {
		return all(`could not narrow runtime dependencies: ${error.message}`);
	}
	return reasons;
}

export function selectPullRequest(workloads, ruleSources) {
	const selection = new Map();
	for (const { id, rule } of workloads) {
		if (rule === 'project') selection.set(id, ['project comparison for every pull request']);
		else if (ruleSources?.[rule] === 'changed') selection.set(id, ['rule runtime code changed']);
	}
	return selection;
}

export { compareRuleSources };
