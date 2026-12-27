import { globSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { formatSlashes } from '@morev/utils';
import ts from 'typescript';

export const testFile = /\.(?:spec|test)\.[cm]?[jt]sx?$/u;
export function projectPath(root: string, path: string) {
	return formatSlashes(relative(root, resolve(root, path)), { to: '/' });
}

export function projectProgram(root: string, scope: 'modules' | 'project' = 'project') {
	const pattern = scope === 'modules' ? 'src/modules' : '{src,performance,scripts}';
	const paths = globSync(`${pattern}/**/*.{ts,mts,cts,tsx,js,mjs,cjs,jsx}`, { cwd: root })
		.filter((path) => scope === 'project' || !testFile.test(path))
		.map((path) => projectPath(root, path)).sort((a, b) => a.localeCompare(b, 'en'));
	const config = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
	if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
	const { options } = ts.parseJsonConfigFileContent({ ...config.config, files: paths, include: [] }, ts.sys, root);
	const program = ts.createProgram(paths.map((path) => join(root, path)), {
		...options, types: [], allowJs: true, noLib: true, noResolve: true,
	});
	return { paths, program, options };
}
