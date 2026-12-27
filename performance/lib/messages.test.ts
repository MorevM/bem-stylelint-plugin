import { describe, expect, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import stylelint from 'stylelint';
import ts from 'typescript';
import { configs, plugins, schemas } from './__tests__/fixtures.ts';
import { diagnostics } from './diagnostics.ts';
import { loadWorkloads } from './workloads.ts';
import type { Plugin } from 'stylelint';

const workloads = await loadWorkloads(process.cwd());
const cwd = resolve('performance');

// Function.length stops at the first default parameter, even when the callback uses more arguments.
function parameterCount(callback: (...args: unknown[]) => string) {
	const parseExpression = (source: string) => {
		const [statement] = ts.createSourceFile('message.js', `(${source})`, ts.ScriptTarget.Latest).statements;
		assert.ok(ts.isExpressionStatement(statement) && ts.isParenthesizedExpression(statement.expression));
		return statement.expression.expression;
	};
	const source = Function.prototype.toString.call(callback);
	const expression = parseExpression(source);
	if (ts.isFunctionLike(expression)) return expression.parameters.length;

	const object = parseExpression(`{ ${source} }`);
	assert.ok(ts.isObjectLiteralExpression(object) && ts.isMethodDeclaration(object.properties[0]));
	return object.properties[0].parameters.length;
}

const profiles = [];
for (const [file, config] of Object.entries(configs)) {
	const suite = dirname(file).slice('performance/fixtures/'.length);
	const [ruleId] = suite.split('/');
	const ruleName = `@morev/bem/${ruleId}`;
	const [primary, options] = config.rules[ruleName];
	const { messages } = options;
	if (messages) profiles.push({ suite, ruleId, ruleName, primary, options, config, messages });
}

describe.each(profiles)('$suite', ({ suite, ruleId, ruleName, primary, options, config, messages }) => {
	const plugin = plugins.find((entry) => entry.ruleName === ruleName);
	assert.ok(plugin);
	const schema = schemas[`src/rules/${ruleId}/${ruleId}.schema.ts`];
	const signatures = schema.secondary.wrapped.entries.messages?.wrapped.entries;
	assert.ok(signatures);

	// Built-in formatters forward all arguments through a rest parameter.
	const overrides = Object.entries(messages).filter(([key, callback]) => callback !== plugin.rule.messages[key]);

	it.each(overrides)('Matches the schema signature of messages.%s', (key, callback) => {
		expect(signatures).toHaveProperty(key);

		const args = signatures[key].wrapped.pipe.find((action) => action.type === 'args');
		assert.ok(args?.schema);

		expect(parameterCount(callback)).toBe(args.schema.items.length);
	});

	it('Calls each configured message and matches the representative diagnostics', async () => {
		const row = workloads.find(({ id }) => id === `${suite}/representative/lint`);

		assert.ok(row?.mode === 'lint', 'Expected a representative scenario');

		const spies = Object.fromEntries(Object.entries(messages)
			.map(([key, callback]) => [key, vi.fn(callback)]));
		const configDirectory = join(cwd, dirname(row.config));
		const { results } = await stylelint.lint({
			cwd,
			configBasedir: configDirectory,
			code: readFileSync(join(cwd, row.input), 'utf8'),
			codeFilename: join(configDirectory, row.filename),
			config: {
				...config,
				plugins: config.plugins.flatMap<Plugin | string>((name) =>
					(name === '@morev/bem-stylelint-plugin' ? plugins : name)),
				rules: { ...config.rules, [ruleName]: [primary, { ...options, messages: spies }] },
			},
		});

		expect(diagnostics(results)).toStrictEqual({ [basename(row.filename)]: row.warnings });

		for (const [key, spy] of Object.entries(spies)) {
			expect(spy, `messages.${key}`).toHaveBeenCalled();
		}
	});
});
