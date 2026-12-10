import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arrayUnique, deepEqual, isArray } from '@morev/utils';

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function hasSameInputs(row, previous, baseDirectory, candidateDirectory) {
	if (!previous) return false;
	const sameFile = (file) => {
		const base = join(baseDirectory, file);
		const candidate = join(candidateDirectory, file);
		return existsSync(base) && existsSync(candidate) && readFileSync(base).equals(readFileSync(candidate));
	};
	if (row.rule === 'project') {
		return row.config === previous.config && deepEqual(row.inputs, previous.inputs)
			&& [row.config, ...row.inputs].every((file) => sameFile(join('project', file)));
	}
	return row.input === previous.input && row.filename === previous.filename && row.config === previous.config
		&& sameFile(row.input) && sameFile(row.config);
}

export async function loadWorkloads(root, suiteDirectory = 'performance') {
	const directory = join(root, suiteDirectory);
	const manifests = readdirSync(join(directory, 'fixtures'), { recursive: true })
		.map((path) => path.split(sep).join('/'))
		.filter((path) => path.endsWith('/scenarios.json'))
		.sort((a, b) => a.localeCompare(b, 'en'));

	const workloads = [];
	for (const path of manifests) {
		const suite = posix.dirname(path);
		const [rule] = suite.split('/');
		const folder = `fixtures/${suite}`;
		const manifest = `${suiteDirectory}/fixtures/${path}`;
		const config = `${folder}/stylelint.config.mjs`;
		const scenarios = readJson(join(root, manifest));
		for (const [name, definition] of Object.entries(scenarios)) {
			const { input, filename = posix.basename(input), warnings, fixed, fixedWarnings = [] } = definition;
			const inputPath = posix.join(folder, input);
			const scenario = {
				rule, filename, config, manifest, input: inputPath,
				files: [`${suiteDirectory}/${inputPath}`, `${suiteDirectory}/${config}`],
			};
			const id = `${suite}/${name}`;
			workloads.push({ ...scenario, id: `${id}/lint`, mode: 'lint', warnings });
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
	const { default: config } = await import(pathToFileURL(configPath).href, importOptions);
	const rules = arrayUnique([config, ...config.overrides ?? []].flatMap((scope) =>
		Object.entries(scope.rules ?? {}).filter(([name, value]) =>
			name.startsWith('@morev/bem/') && (isArray(value) ? value[0] : value) !== null)
			.map(([name]) => name)));
	const files = readdirSync(project).filter((file) => /\.(?:css|scss)$/u.test(file))
		.sort((a, b) => a.localeCompare(b, 'en'));
	for (const mode of ['warm', 'cli']) {
		workloads.push({
			id: `project/${mode}`, rule: 'project', mode, rules, config: projectConfig, inputs: files,
			files: [...files, projectConfig, 'expected.json'].map((file) => `${suiteDirectory}/project/${file}`),
		});
	}
	return workloads;
}
