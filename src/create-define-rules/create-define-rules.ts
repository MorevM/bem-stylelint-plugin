import { arraySwapMutable, isArray, isUndefined, toArray, tsObject } from '@morev/utils';
import type { PluginGlobals, RulesSchema } from '#modules/meta';
import type {
	CreateDefineRules,
	DefineRulesFunction,
	DefineRulesInput,
	DefineRulesResult,
	EmptyInput,
	ExactRulesInput,
	PluginConfig,
} from './create-define-rules.types.ts';

const rulesWithBemOptions = [
	'@morev/bem/block-variable',
	'@morev/bem/match-file-name',
	'@morev/bem/no-block-properties',
	'@morev/bem/no-chained-entities',
	'@morev/bem/no-detached-entities',
	'@morev/bem/no-grouped-entities',
	'@morev/bem/no-misplaced-relational-styles',
	'@morev/bem/no-mixed-entities',
	'@morev/bem/no-side-effects',
	'@morev/bem/order',
	'@morev/bem/selector-pattern',
	'@morev/bem/selector-variable-pattern',
] as const satisfies ReadonlyArray<keyof RulesSchema>;

type RuleWithBemOptions = (typeof rulesWithBemOptions)[number];

const normalizeRules = <
	const Globals extends PluginGlobals = EmptyInput,
	const Rules extends DefineRulesInput = EmptyInput,
>(schema: PluginConfig<Globals, Rules>): DefineRulesResult<Rules, Globals> => {
	const rules: DefineRulesInput = schema.rules ?? {};
	const ruleNames = tsObject.keys(rules);

	// Stylelint 16 and 17 can retain a detached-entity warning after the chained-entity fix moves the rule.
	const chained = rules['@morev/bem/no-chained-entities'];
	const detached = rules['@morev/bem/no-detached-entities'];
	const isDetachedEnabled = isArray(detached) ? detached[0] : detached;
	const canFixChained = isArray(chained) && chained[0] === true
		&& chained[1]?.autofix?.enabled === true && !chained[1].disableFix;
	if (isDetachedEnabled && canFixChained) {
		const chainedIndex = ruleNames.indexOf('@morev/bem/no-chained-entities');
		const detachedIndex = ruleNames.indexOf('@morev/bem/no-detached-entities');
		if (chainedIndex > detachedIndex) arraySwapMutable(ruleNames, detachedIndex, chainedIndex);
	}

	return tsObject.fromEntries(
		ruleNames.map((ruleName) => {
			const [primary, secondary] = toArray(rules[ruleName]) as [unknown, Record<string, unknown>?];
			const options = { ...secondary };

			if (rulesWithBemOptions.includes(ruleName)) {
				// Existing callers receive a separators key even when no convention is configured.
				const { globals } = schema;
				for (const key of ['separators', 'utilityClasses'] as const) {
					const value = globals?.[key];
					if (isUndefined(value)) {
						if (key === 'separators' && !(key in options)) options.separators = undefined;
						continue;
					}
					if (key in options) {
						throw new TypeError(`Remove "${key}" from "${ruleName}". It is already set in createDefineRules().`);
					}
					options[key] = value;
				}
			}

			return [ruleName, [primary, options]];
		}),
	) as DefineRulesResult<Rules, Globals>;
};

/**
 * Creates a `defineRules` function bound to a specific set of global plugin options. \
 * This factory allows to define rules without repeating global settings each time.
 *
 * @example
 * ```ts
 * const defineRules = createDefineRules({
 *   separators: {
 *     element: '__',
 *     modifier: '--',
 *     modifierValue: '_',
 *   },
 * });
 *
 * export default {
 *   rules: defineRules({
 *     '@morev/bem/selector-pattern': true,
 *   }),
 * };
 * ```
 *
 * @param   globals   Global plugin options shared across rules.
 *
 * @returns           A function that accepts a `RulesSchema` object and returns a normalized rules config.
 */
const createDefineRules = (<const Globals extends PluginGlobals = EmptyInput>(globals?: Globals) => {
	/**
	 * Defines Stylelint rules with type-safe options and applied globals.
	 *
	 * @param   rules   A partial rules schema where each key is a rule name and value is its config.
	 *
	 * @returns         A normalized rules object ready for Stylelint configuration.
	 */
	return (<const Rules extends DefineRulesInput = EmptyInput>(
		rules?: ExactRulesInput<Rules, Globals>,
	): DefineRulesResult<Rules, Globals> => {
		return normalizeRules<Globals, Rules>({ globals, rules });
	}) as DefineRulesFunction<Globals>;
}) as CreateDefineRules;

/**
 * Defines type-safe Stylelint rules with per-rule BEM options.
 */
const defineRules = createDefineRules();

export { createDefineRules, defineRules };

export type { RuleWithBemOptions };
