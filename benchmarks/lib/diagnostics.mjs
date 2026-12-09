import assert from 'node:assert/strict';
import { basename } from 'node:path';

export function diagnostics(results) {
	return Object.fromEntries(results.map(({ source, warnings, invalidOptionWarnings, parseErrors, ignored }) => {
		assert.ok(!ignored, `Stylelint ignored ${source}`);
		assert.deepEqual(invalidOptionWarnings, []);
		assert.deepEqual(parseErrors, []);
		return [basename(source), warnings.map(({ line, column, endLine, endColumn, text }) =>
			`${line}:${column}-${endLine}:${endColumn} ${text}`)];
	}));
}
