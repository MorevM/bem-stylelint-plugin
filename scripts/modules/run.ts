import { isError } from '@morev/utils';
import { modules } from './catalog.ts';

try {
	process.stdout.write(`${modules(process.cwd(), process.argv.slice(2))}\n`);
} catch (error) {
	console.error(isError(error) ? error.message : String(error));
	process.exitCode = 1;
}
