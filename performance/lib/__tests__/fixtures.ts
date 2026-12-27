import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatSlashes } from '@morev/utils';
import exportedPlugins from '../../../src/index.ts';
import type { Config } from 'stylelint';

/**
 * Fixture callbacks are inspected by name and wrapped with spies.
 */
type Messages = Record<string, (...args: unknown[]) => string>;

/**
 * Each fixture enables its rule with a primary option and a settings object.
 */
type FixtureConfig = Omit<Config, 'plugins' | 'rules'> & {
	/**
	 * Module names resolved relative to the fixture config.
	 */
	plugins: string[];

	/**
	 * Secondary settings include the overrides supplied by the fixture.
	 */
	rules: Record<string, [true, Record<string, unknown> & { messages?: Messages }]>;
};

/**
 * Entries of an optional Valibot object before defaults are applied.
 */
type OptionalObject<Entries> = {
	/**
	 * Shape exposed by the wrapped object schema.
	 */
	wrapped: { entries: Entries };
};

/**
 * Only the argument validation step determines a message's expected arity.
 */
type MessageAction = {
	/**
	 * Discriminator for the Valibot pipeline step.
	 */
	type: string;

	/**
	 * The args transformation wraps the argument tuple.
	 */
	schema?: { items: unknown[] };
};

/**
 * Inspect the runtime schema because the published types omit the validation pipeline.
 */
type RuleSchema = {
	/**
	 * Supported options, including each custom message when available.
	 */
	secondary: OptionalObject<Record<string, unknown> & {
		/**
		 * A separate signature for every diagnostic.
		 */
		messages?: OptionalObject<Record<string, { wrapped: { pipe: MessageAction[] } }>>;
	}>;
};

async function loadEntries<T>(pattern: string, key: string) {
	const entries = await Promise.all(globSync(pattern).map(async (file) => {
		const module: Record<string, T> = await import(pathToFileURL(file).href);
		return [formatSlashes(file, { to: '/' }), module[key]] as const;
	}));
	return Object.fromEntries(entries);
}

export const schemas = await loadEntries<RuleSchema>('src/rules/*/*.schema.ts', 'schema');
export const configs = await loadEntries<FixtureConfig>('performance/fixtures/**/stylelint.config.mjs', 'default');
export const plugins = exportedPlugins.map((plugin) => {
	assert.ok('ruleName' in plugin);
	return plugin;
});
