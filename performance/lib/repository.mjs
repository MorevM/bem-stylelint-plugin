import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { arrayUnique } from '@morev/utils';

const pnpm = (cwd, ...args) => execFileSync('pnpm', args, { cwd, stdio: 'inherit' });

export function git(...args) {
	return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function changedPaths(base) {
	return arrayUnique([
		...git('diff', '--name-only', '--no-renames', '-z', base, '--').split('\0'),
		...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
	]).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en'));
}

export function fingerprint(paths) {
	const hash = createHash('sha256');
	for (const file of paths) {
		hash.update(file).update('\0');
		hash.update(existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'deleted');
	}
	return hash.digest('hex');
}

export function extractBase(temporary, revision) {
	const directory = join(temporary, 'base');
	const archive = join(temporary, 'base.tar');
	mkdirSync(directory);
	git('archive', '--format=tar', '-o', archive, revision);
	execFileSync('tar', ['-xf', archive, '-C', directory]);
	return directory;
}

export function copyWorkingTree(target) {
	const files = git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean);
	for (const file of files) {
		if (!existsSync(file)) continue;
		const destination = join(target, file);
		mkdirSync(dirname(destination), { recursive: true });
		cpSync(file, destination, { verbatimSymlinks: true });
	}
}

export function buildRevisions(baseRoot, directory, basePackage) {
	const headRoot = join(directory, 'candidate');
	copyWorkingTree(headRoot);
	const installed = join(process.cwd(), 'node_modules');
	symlinkSync(installed, join(headRoot, 'node_modules'), 'dir');
	const hasSameLock = ['pnpm-lock.yaml', 'pnpm-workspace.yaml'].every((name) =>
		readFileSync(join(baseRoot, name)).equals(readFileSync(join(headRoot, name))));
	if (hasSameLock) symlinkSync(installed, join(baseRoot, 'node_modules'), 'dir');
	else pnpm(baseRoot, 'install', '--frozen-lockfile', '--ignore-scripts');
	if (basePackage) {
		execFileSync('tar', ['-xzf', basePackage, '-C', baseRoot, '--strip-components=1', 'package/dist']);
		process.stdout.write('Using the cached base build.\n');
	} else {
		pnpm(baseRoot, 'run', 'build');
	}
	pnpm(headRoot, 'run', 'build');
	return headRoot;
}
