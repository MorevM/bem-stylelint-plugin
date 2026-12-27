import assert from 'node:assert/strict';
import { basename } from 'node:path';
import type { LintResult } from 'stylelint';

export function diagnostics(results: LintResult[]) {
	return Object.fromEntries(results.map(({ source, warnings, invalidOptionWarnings, parseErrors, ignored }) => {
		assert.ok(source, 'Expected a source filename in the lint result');
		assert.ok(!ignored, `Stylelint ignored ${source}`);
		assert.deepEqual(invalidOptionWarnings, []);
		assert.deepEqual(parseErrors, []);
		return [basename(source), warnings.map(({ line, column, endLine, endColumn, text }) =>
			`${line}:${column}-${String(endLine)}:${String(endColumn)} ${text}`)];
	}));
}
