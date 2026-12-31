import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arrayUnique, deepEqual, formatSlashes, isArray } from '@morev/utils';
import type { Config } from 'stylelint';

/**
 * One entry in a fixture's scenarios.json, with paths relative to its directory.
 */
type Scenario = {
	/**
	 * Stylesheet passed to the rule.
	 */
	input: string;

	/**
	 * Virtual filename used by rules that check file or directory names.
	 */
	filename?: string;

	/**
	 * Diagnostics before autofixing, including source ranges.
	 */
	warnings: string[];

	/**
	 * Expected output file, or false to verify that --fix leaves this input unchanged.
	 */
	fixed?: string | false;

	/**
	 * Diagnostics remaining after both the first and the repeated fix.
	 */
	fixedWarnings?: string[];
};

/**
 * Fields shared by the per-rule measurements and the full project runs.
 */
type WorkloadIdentity = {
	/**
	 * Stable key used to pair scenarios across revisions.
	 */
	id: string;

	/**
	 * Rule directory name or the reserved project identifier.
	 */
	rule: string;

	/**
	 * Stylelint configuration path relative to the prepared project.
	 */
	config: string;

	/**
	 * Repository paths that can affect this measurement.
	 */
	files: string[];
};

/**
 * A single stylesheet, resolved from a rule's scenario manifest.
 */
type RuleWorkload = Required<Pick<Scenario, 'input' | 'filename' | 'warnings'>> & {
	/**
	 * Repository path of the scenario definitions.
	 */
	manifest: string;

	/**
	 * The rule directory identifies the only enabled rule.
	 */
	rules?: never;
} & (
	| {
		mode: 'lint';

		/**
		 * Verify an unchanged fix outside the timer for unsupported syntax or disabled fixes.
		 */
		expectUnchanged: boolean;
	}
	| {
		/**
		 * A successful fix must match the expected output and remain stable on the next pass.
		 */
		mode: 'fix';

		/**
		 * Expected output file relative to the fixture root.
		 */
		fixed: string;
	}
);

/**
 * Project runs lint the entire input set together.
 */
type ProjectWorkload = {
	/**
	 * Either reuse the Stylelint API or start a fresh CLI process.
	 */
	mode: 'warm' | 'cli';

	/**
	 * Enabled plugin rules, including overrides.
	 */
	rules: string[];

	/**
	 * Stylesheets relative to the project root.
	 */
	inputs: string[];

	/**
	 * Project inputs are discovered directly from the directory.
	 */
	manifest?: never;
};

/**
 * One independently measured task in the comparison.
 */
export type Workload = WorkloadIdentity & (RuleWorkload | ProjectWorkload);

export const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

export function hasSameInputs(
	row: Workload, previous: Workload | undefined, baseDirectory: string, candidateDirectory: string,
) {
	if (!previous) return false;
	const sameFile = (file: string) => {
		const base = join(baseDirectory, file);
		const candidate = join(candidateDirectory, file);
		return existsSync(base) && existsSync(candidate) && readFileSync(base).equals(readFileSync(candidate));
	};
	if (row.rules) {
		if (!previous.rules) return false;
		return row.config === previous.config && deepEqual(row.inputs, previous.inputs)
			&& [row.config, ...row.inputs].every((file) => sameFile(join('project', file)));
	}
	if (previous.rules) return false;
	return row.input === previous.input && row.filename === previous.filename
		&& row.config === previous.config && sameFile(row.input) && sameFile(row.config);
}

export async function loadWorkloads(root: string, suiteDirectory = 'performance') {
	const directory = join(root, suiteDirectory);
	const manifests = readdirSync(join(directory, 'fixtures'), { recursive: true, encoding: 'utf8' })
		.map((path) => formatSlashes(path, { to: '/' }))
		.filter((path) => path.endsWith('/scenarios.json'))
		.sort((a, b) => a.localeCompare(b, 'en'));

	const workloads: Workload[] = [];
	for (const path of manifests) {
		const suite = posix.dirname(path);
		const [rule] = suite.split('/');
		const folder = `fixtures/${suite}`;
		const manifest = `${suiteDirectory}/fixtures/${path}`;
		const config = `${folder}/stylelint.config.mjs`;
		const scenarios = readJson<Record<string, Scenario>>(join(root, manifest));
		for (const [name, definition] of Object.entries(scenarios)) {
			const { input, filename = posix.basename(input), warnings, fixed, fixedWarnings = [] } = definition;
			const inputPath = posix.join(folder, input);
			const scenario = {
				rule, filename, config, manifest, input: inputPath,
				files: [`${suiteDirectory}/${inputPath}`, `${suiteDirectory}/${config}`],
			};
			const id = `${suite}/${name}`;
			workloads.push({ ...scenario, id: `${id}/lint`, mode: 'lint', warnings, expectUnchanged: fixed === false });
			if (fixed) {
				const fixedPath = posix.join(folder, fixed);
				workloads.push({
					...scenario, id: `${id}/fix`, mode: 'fix', fixed: fixedPath, warnings: fixedWarnings,
					files: [...scenario.files, `${suiteDirectory}/${fixedPath}`],
				});
			}
		}
	}

	const project = join(directory, 'project');
	if (!existsSync(project)) return workloads;
	const projectConfig = existsSync(join(project, 'stylelint.config.mjs'))
		? 'stylelint.config.mjs'
		: 'stylelint.config.json';
	const configPath = join(project, projectConfig);
	const importOptions = projectConfig.endsWith('.json') ? { with: { type: 'json' } } : undefined;
	const { default: config }: { default: Config } = await import(pathToFileURL(configPath).href, importOptions);
	const rules = arrayUnique([config, ...config.overrides ?? []].flatMap((scope) =>
		Object.entries(scope.rules ?? {}).filter(([name, value]) =>
			name.startsWith('@morev/bem/') && (isArray(value) ? value[0] : value) !== null)
			.map(([name]) => name)));
	const files = readdirSync(project).filter((file) => /\.(?:css|scss)$/u.test(file))
		.sort((a, b) => a.localeCompare(b, 'en'));
	for (const mode of ['warm', 'cli'] as const) {
		workloads.push({
			id: `project/${mode}`, rule: 'project', mode, rules, config: projectConfig, inputs: files,
			files: [...files, projectConfig, 'expected.json'].map((file) => `${suiteDirectory}/project/${file}`),
		});
	}
	return workloads;
}

export function verifyCoverage(workloads: Workload[], plugin: { rules: string[]; fixable: string[] }) {
	const covered = new Set(workloads.filter(({ mode }) => mode === 'lint').map(({ rule }) => `@morev/bem/${rule}`));
	assert.deepEqual(covered, new Set(plugin.rules), 'Every exported rule needs benchmark inputs');
	const fixes = workloads.filter(({ mode }) => mode === 'fix');
	const fixIds = new Set(fixes.map(({ id }) => id));
	for (const name of plugin.fixable) {
		assert.ok(fixes.some(({ rule }) => `@morev/bem/${rule}` === name), `Missing autofix fixture for ${name}`);
	}
	for (const row of workloads) {
		if (row.mode !== 'lint' || row.expectUnchanged || !plugin.fixable.includes(`@morev/bem/${row.rule}`)) continue;
		assert.ok(fixIds.has(row.id.replace(/\/lint$/u, '/fix')), `Missing autofix fixture for ${row.id}`);
	}
}

export function compatibleRows<T extends Pick<Workload, 'id' | 'rule' | 'rules'>>(
	rows: T[], before: T[], baseRules: string[],
) {
	const previous = new Map(before.map((row) => [row.id, row]));
	return rows.map((row) => {
		const required = row.rules ?? [`@morev/bem/${row.rule}`];
		const missing = required.filter((rule) => !baseRules.includes(rule));
		let reason;
		if (missing.length) reason = `base does not provide ${missing.join(', ')}`;
		else if (before.length && !previous.has(row.id)) reason = 'new workload in candidate';
		return { row, previous: previous.get(row.id), reason };
	});
}
