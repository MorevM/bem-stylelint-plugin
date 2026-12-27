import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arraysUnion, deepEqual, isError, isPlainObject, isUndefined } from '@morev/utils';
import type { ChangeReasons, CheckScope, IncludeChange } from './types.ts';

const all: CheckScope[] = ['rules', 'tests', 'scenarios', 'typecheck'];
const packaged: CheckScope[] = ['package', 'typecheck'];
const metadata = new Set([
	'author', 'bugs', 'description', 'homepage', 'keywords', 'license', 'repository', 'version',
	'contributors', 'funding', 'publishConfig', 'private',
]);
const packageFields = new Set(['exports', 'main', 'module', 'types', 'typings', 'typesVersions', 'files', 'engines']);

function scriptChecks(name: string): CheckScope[] {
	if (/^(?:post|pre)?(?:build|generate-meta|pack|prepare|test:package)$/u.test(name)) return ['package'];
	if (name === 'test') return ['tests'];
	if (name === 'typecheck') return ['typecheck'];
	if (name === 'perf') return ['scenarios'];
	return [];
}

function developmentChecks(name: string): CheckScope[] {
	if (/^(?:@vitest\/|vitest$|vite-tsconfig-paths$|@morev\/stylelint-testing-library$)/u.test(name)) return ['tests'];
	if (name === 'typescript') return ['tests', ...packaged];
	if (name === 'tsdown' || name === 'tsx') return ['package'];
	if (name === 'esbuild') return ['scenarios'];
	if (name.startsWith('@types/') || name === '@total-typescript/ts-reset') return ['typecheck'];
	if (['stylelint', 'postcss-scss', 'postcss-sass'].includes(name)) return all;
	if (/^(?:@cspell\/|@release-it\/|@morev\/(?:commitlint|eslint|stylelint)-config$)/u.test(name)) return [];
	if ([
		'cspell', 'eslint', 'lefthook', 'mdast-util-from-markdown', 'release-it',
		'sass-embedded', 'unplugin-vue-components', 'vitepress', 'vue',
	].includes(name)) return [];
	return all;
}

function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>) {
	return arraysUnion(Object.keys(before), Object.keys(after))
		.filter((key) => !deepEqual(before[key], after[key]));
}

const readManifest = (root: string): unknown => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function inspectManifest({ baseRoot, headRoot }: { baseRoot?: string; headRoot: string }, include: IncludeChange) {
	if (!baseRoot) return include('package.json (no comparison base)', all);
	const before = readManifest(baseRoot);
	const after = readManifest(headRoot);
	if (!isPlainObject(before) || !isPlainObject(after)) throw new Error('Expected a package manifest');

	// Node resolves conditional imports and exports in key order.
	const keys = new Set(changedKeys(before, after));
	for (const field of ['exports', 'imports']) {
		if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) keys.add(field);
	}
	for (const key of keys) {
		if (metadata.has(key)) continue;
		const reason = `package.json.${key}`;
		if (key === 'scripts' || key === 'devDependencies') {
			const prior = before[key];
			const current = after[key];
			if ((!isUndefined(prior) && !isPlainObject(prior)) || (!isUndefined(current) && !isPlainObject(current))) {
				include(reason);
				continue;
			}
			const classify = key === 'scripts' ? scriptChecks : developmentChecks;
			for (const name of changedKeys(prior ?? {}, current ?? {})) {
				include(`${reason}.${name}`, classify(name));
			}
		} else if (key === 'imports') {
			include(reason, [...all, 'package']);
		} else {
			include(reason, packageFields.has(key) ? packaged : all);
		}
	}
}

export function changeScope(context: { baseRoot?: string; headRoot: string; paths: string[] }) {
	const reasons: ChangeReasons = { rules: [], tests: [], scenarios: [], typecheck: [], package: [] };
	function include(reason: string, checks: CheckScope[] = all) {
		for (const check of checks) reasons[check].push(reason);
	}
	for (const path of context.paths) {
		if (path === 'package.json') {
			try {
				inspectManifest(context, include);
			} catch (error) {
				include(`Could not compare package.json: ${isError(error) ? error.message : String(error)}`);
			}
		} else if (['pnpm-lock.yaml', 'pnpm-workspace.yaml'].includes(path) || path.startsWith('tsconfig.')) {
			include(path);
		} else if (path === 'scripts/project.ts' || /^(?:performance|scripts\/(?:affected|modules))\/.*\.ts$/u.test(path)) {
			include(path, ['typecheck']);
		} else if (path.startsWith('vitest.')) {
			include(path, ['tests']);
		} else if (path.startsWith('tsdown.') || path.startsWith('scripts/package-consumer/')) {
			include(path, ['package']);
		}
	}
	return { reasons, include };
}
