import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import stylelint from 'stylelint';
import ts from 'typescript';
import plugins from '../../src/index.ts';
import { diagnostics } from './diagnostics.mjs';
import { loadWorkloads } from './workloads.mjs';

const schemas = import.meta.glob('/src/rules/*/*.schema.ts', { eager: true, import: 'schema' });
const configs = import.meta.glob('/performance/fixtures/**/stylelint.config.mjs', { eager: true, import: 'default' });
const workloads = await loadWorkloads(process.cwd());
const cwd = resolve('performance');

// Function.length stops at the first default parameter, even when the callback uses more arguments.
function parameterCount(callback) {
	const parseExpression = (source) => ts.createSourceFile('message.js', `(${source})`, ts.ScriptTarget.Latest)
		.statements[0].expression.expression;
	const source = Function.prototype.toString.call(callback);
	const expression = parseExpression(source);
	const fn = ts.isFunctionLike(expression) ? expression : parseExpression(`{ ${source} }`).properties[0];
	return fn.parameters.length;
}

const profiles = [];
for (const [file, config] of Object.entries(configs)) {
	const suite = dirname(file).slice('/performance/fixtures/'.length);
	const [ruleId] = suite.split('/');
	const ruleName = `@morev/bem/${ruleId}`;
	const [primary, options] = config.rules[ruleName];
	if (options?.messages) profiles.push({ suite, ruleId, ruleName, primary, options, config });
}

describe.each(profiles)('$suite', ({ suite, ruleId, ruleName, primary, options, config }) => {
	const { rule } = plugins.find((plugin) => plugin.ruleName === ruleName);
	const schema = schemas[`/src/rules/${ruleId}/${ruleId}.schema.ts`];
	const messages = schema.secondary.wrapped.entries.messages.wrapped.entries;

	// Built-in formatters forward all arguments through a rest parameter.
	const overrides = Object.entries(options.messages).filter(([key, callback]) => callback !== rule.messages[key]);

	it.each(overrides)('Matches the schema signature of messages.%s', (key, callback) => {
		expect(messages).toHaveProperty(key);

		const args = messages[key].wrapped.pipe.find((action) => action.type === 'args');

		expect(parameterCount(callback)).toBe(args.schema.items.length);
	});

	it('Calls each configured message and matches the representative diagnostics', async () => {
		const row = workloads.find(({ id }) => id === `${suite}/representative/lint`);

		expect(row, 'Expected a representative scenario').toBeDefined();

		const spies = Object.fromEntries(Object.entries(options.messages)
			.map(([key, callback]) => [key, vi.fn(callback)]));
		const configDirectory = join(cwd, dirname(row.config));
		const { results } = await stylelint.lint({
			cwd,
			configBasedir: configDirectory,
			code: readFileSync(join(cwd, row.input), 'utf8'),
			codeFilename: join(configDirectory, row.filename),
			config: {
				...config,
				plugins: config.plugins.flatMap((plugin) => (plugin === '@morev/bem-stylelint-plugin' ? plugins : plugin)),
				rules: { ...config.rules, [ruleName]: [primary, { ...options, messages: spies }] },
			},
		});

		expect(diagnostics(results)).toStrictEqual({ [basename(row.filename)]: row.warnings });

		for (const [key, spy] of Object.entries(spies)) {
			expect(spy, `messages.${key}`).toHaveBeenCalled();
		}
	});
});
