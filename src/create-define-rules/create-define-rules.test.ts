import { tsObject } from '@morev/utils';
import ts from 'typescript';
import {
	getTypeScriptCompletionDetails,
	getTypeScriptCompletionNames,
	getTypeScriptQuickInfo,
	typeScriptCompletionMarker,
} from '#modules/test-utils';
import { createDefineRules, defineRules as definePluginRules } from './create-define-rules.ts';
import type { ProcessedPattern } from '#rules/selector-pattern/selector-pattern.types';
import type { SelectorVariablePatternContext } from '#rules/selector-variable-pattern/selector-variable-pattern.types';

const autocompleteTestTimeoutMs = 10_000;

const createSideEffectsSource = (options: string, globals = '') => `
	import { createDefineRules } from './src/create-define-rules/index.ts';

	const defineRules = createDefineRules(${globals});
	defineRules({ '@morev/bem/no-side-effects': [true, { ${options} }] });
`;


describe(createDefineRules, () => {
	it('Allows omitted globals and rules arguments', () => {
		const defineRules = createDefineRules();

		const rules = defineRules();

		expect(rules).toStrictEqual({});

		expectTypeOf<keyof typeof rules>().toEqualTypeOf<never>();
	});

	it('Runs the chained entity fix before checking for detached entities', () => {
		const rules = definePluginRules({
			'@morev/bem/no-detached-entities': [true, { severity: 'warning' }],
			'@morev/bem/order': true,
			'@morev/bem/no-chained-entities': [true, { autofix: { enabled: true } }],
		});

		expect(tsObject.keys(rules)).toStrictEqual([
			'@morev/bem/no-chained-entities',
			'@morev/bem/order',
			'@morev/bem/no-detached-entities',
		]);
		expect(rules['@morev/bem/no-detached-entities'][1].severity).toBe('warning');
	});

	it.each([
		{ reason: 'autofix is omitted', setting: true },
		{ reason: 'only empty parent removal is configured', setting: [true, { autofix: { removeEmptyParents: true } }] },
		{ reason: 'Stylelint disables fixes', setting: [true, { autofix: { enabled: true }, disableFix: true }] },
		{ reason: 'the rule is disabled', setting: [null, { autofix: { enabled: true } }] },
	] as const)('Preserves rule order when $reason', ({ setting }) => {
		const rules = {
			'@morev/bem/no-detached-entities': true,
			'@morev/bem/no-chained-entities': setting,
		} as const;

		expect(tsObject.keys(definePluginRules(rules))).toStrictEqual(tsObject.keys(rules));
	});

	it('Preserves the order when no-chained-entities already precedes no-detached-entities', () => {
		const defineRules = createDefineRules({ separators: { element: '__' } });
		const rules = {
			'@morev/bem/no-chained-entities': [true, { autofix: { enabled: true } }],
			'@morev/bem/block-variable': true,
			'@morev/bem/no-detached-entities': true,
		} as const;

		expect(tsObject.keys(defineRules(rules))).toStrictEqual(tsObject.keys(rules));
	});

	it('Keeps no-chained-entities in place when no-detached-entities is absent', () => {
		const rules = definePluginRules({
			'@morev/bem/no-chained-entities': [true, { autofix: { enabled: true } }],
			'@morev/bem/order': true,
		});

		expect(tsObject.keys(rules)).toStrictEqual(['@morev/bem/no-chained-entities', '@morev/bem/order']);
	});

	it('Preserves exact rule names and normalized rule values', () => {
		const defineRules = createDefineRules({});

		const rules = defineRules({
			'@morev/bem/no-unused-variables': [true, {
				checkRoot: true,
				ignore: ['b'],
			}],
		});

		expectTypeOf<keyof typeof rules>().toEqualTypeOf<'@morev/bem/no-unused-variables'>();
		expectTypeOf(rules).not.toHaveProperty('@morev/bem/block-variable');
		expectTypeOf(rules['@morev/bem/no-unused-variables']).toEqualTypeOf<[
			true,
			{
				readonly checkRoot: true;
				readonly ignore: readonly ['b'];
			},
		]>();
	});

	it('Preserves exact rule names from const object literals', () => {
		const defineRules = createDefineRules({});

		const rules = defineRules({
			'@morev/bem/no-unused-variables': [true, { checkRoot: true }],
		} as const);

		expectTypeOf<keyof typeof rules>().toEqualTypeOf<'@morev/bem/no-unused-variables'>();
		expectTypeOf(rules['@morev/bem/no-unused-variables']).toEqualTypeOf<[
			true,
			{ readonly checkRoot: true },
		]>();
	});

	it('Allows arbitrary secondary options without typing them explicitly', () => {
		const defineRules = createDefineRules({});

		const rules = defineRules({
			'@morev/bem/block-variable': [true, {
				firstChild: true,
				severity: 'warning',
			}],
		});

		expectTypeOf(rules['@morev/bem/block-variable']).toEqualTypeOf<[
			true,
			{
				readonly firstChild: true;
				readonly severity: 'warning';
				readonly separators: undefined;
			},
		]>();
	});

	it('Shares utilities independently of local separators and preserves literal names', () => {
		const utilityClasses = ['is-*', /^js-/u] as const;
		const rules = createDefineRules({ utilityClasses })({
			'@morev/bem/order': [true, { separators: { modifier: '_' } }],
		});
		const [, options] = rules['@morev/bem/order'];

		expect(options).toStrictEqual({ utilityClasses, separators: { modifier: '_' } });

		expectTypeOf(options.utilityClasses).toEqualTypeOf<typeof utilityClasses>();
		expectTypeOf(options.separators.modifier).toEqualTypeOf<'_'>();
	});

	it('Preserves local utilities when separators are shared', () => {
		const rules = createDefineRules({ separators: { modifier: '_' } })({
			'@morev/bem/no-side-effects': [true, { utilityClasses: ['is-*'] }],
		});
		const [, options] = rules['@morev/bem/no-side-effects'];

		expect(options).toStrictEqual({ utilityClasses: ['is-*'], separators: { modifier: '_' } });

		expectTypeOf(options.utilityClasses).toEqualTypeOf<readonly ['is-*']>();
	});

	it('Accepts partial global separators', () => {
		const defineRules = createDefineRules({
			separators: {
				element: '__',
			},
		});

		const rules = defineRules({
			'@morev/bem/block-variable': [true, { firstChild: true }],
			'@morev/bem/no-selectors-in-at-rules': true,
			'@morev/bem/no-unused-variables': true,
		});

		expect(rules['@morev/bem/no-selectors-in-at-rules']).toStrictEqual([true, {}]);
		expect(rules['@morev/bem/no-unused-variables']).toStrictEqual([true, {}]);

		expectTypeOf(rules['@morev/bem/block-variable']).toEqualTypeOf<[
			true,
			{
				readonly firstChild: true;
				readonly separators: {
					readonly element: '__';
				};
			},
		]>();
	});

	it('Reflects global separators in BEM rule values', () => {
		const separators = {
			element: '__',
			modifier: '--',
			modifierValue: '_',
		} as const;

		const defineRules = createDefineRules({ separators });

		const rules = defineRules({
			'@morev/bem/block-variable': [true, { firstChild: true }],
		});

		expect(rules).toStrictEqual({
			'@morev/bem/block-variable': [true, {
				firstChild: true,
				separators,
			}],
		});

		expectTypeOf<keyof typeof rules>().toEqualTypeOf<'@morev/bem/block-variable'>();
		expectTypeOf(rules['@morev/bem/block-variable']).toEqualTypeOf<[
			true,
			{
				readonly firstChild: true;
				readonly separators: typeof separators;
			},
		]>();
	});

	it('Reflects omitted global separators in BEM rule values', () => {
		const defineRules = createDefineRules();

		const rules = defineRules({
			'@morev/bem/block-variable': [true, { firstChild: true }],
		});

		expect(rules).toStrictEqual({
			'@morev/bem/block-variable': [true, {
				firstChild: true,
				separators: undefined,
			}],
		});

		expectTypeOf(rules['@morev/bem/block-variable']).toEqualTypeOf<[
			true,
			{
				readonly firstChild: true;
				readonly separators: undefined;
			},
		]>();
	});

	it('Preserves local separators when the factory supplies none', () => {
		const defineRules = createDefineRules();
		const rules = defineRules({
			'@morev/bem/no-side-effects': [true, { separators: { modifier: '_' } }],
		});

		const { separators } = rules['@morev/bem/no-side-effects'][1];

		expect(separators).toStrictEqual({ modifier: '_' });

		expectTypeOf(separators).toEqualTypeOf<{ readonly modifier: '_' }>();
	});

	it('Preserves contextual typing for callback options', () => {
		const defineRules = createDefineRules();

		defineRules({
			'@morev/bem/selector-variable-pattern': [true, {
				resolve: (context) => {
					expectTypeOf(context).toEqualTypeOf<SelectorVariablePatternContext>();

					return null;
				},
			}],
		});
	});

	it('Allows omitted selector variable pattern options', () => {
		const defineRules = createDefineRules();

		const rules = defineRules({
			'@morev/bem/selector-variable-pattern': true,
		});

		expect(rules).toStrictEqual({
			'@morev/bem/selector-variable-pattern': [true, { separators: undefined }],
		});

		expectTypeOf(rules['@morev/bem/selector-variable-pattern']).toEqualTypeOf<[
			true,
			{ readonly separators: undefined },
		]>();
	});

	it('Preserves readonly resolver context and nullable results', () => {
		const defineRules = createDefineRules();

		expect(defineRules({
			'@morev/bem/selector-variable-pattern': [true, {
				resolve: (context) => {
					// @ts-expect-error Resolver contexts remain readonly.
					context.selector.block = 'another';
					// @ts-expect-error Resolver paths remain readonly arrays.
					context.owner?.path.push('.another');
					return context.owner ? /element/ : undefined;
				},
				messages: {
					invalidName: (actualName, expected, context) => {
						expectTypeOf(actualName).toEqualTypeOf<string>();
						expectTypeOf(expected).toEqualTypeOf<string | RegExp>();
						expectTypeOf(context).toEqualTypeOf<SelectorVariablePatternContext>();

						return actualName;
					},
				},
			}],
		})).toHaveProperty('@morev/bem/selector-variable-pattern');
	});

	it('Exposes the target, parents and steps together in nesting suggestions', () => {
		const defineRules = createDefineRules();

		expect(defineRules({
			'@morev/bem/no-detached-entities': [true, {
				messages: {
					detached: (selector, owners, path, suggestion) => {
						expectTypeOf(selector).toEqualTypeOf<string>();
						expectTypeOf(suggestion).toEqualTypeOf<{
							readonly target: string;
							readonly parents: typeof owners;
							readonly steps: typeof path;
						}>();

						return suggestion.target;
					},
				},
			}],
		})).toHaveProperty('@morev/bem/no-detached-entities');
	});

	it('Infers complete selector-pattern message arguments', () => {
		const defineRules = createDefineRules();

		expect(defineRules({
			'@morev/bem/selector-pattern': [true, {
				messages: {
					utility: (name, fullSelector, patterns) => {
						expectTypeOf(name).toEqualTypeOf<string>();
						expectTypeOf(fullSelector).toEqualTypeOf<string>();
						expectTypeOf(patterns).toEqualTypeOf<ProcessedPattern[]>();

						return fullSelector;
					},
					block: (name, fullSelector, patterns) => {
						expectTypeOf(name).toEqualTypeOf<string>();
						expectTypeOf(fullSelector).toEqualTypeOf<string>();
						expectTypeOf(patterns).toEqualTypeOf<ProcessedPattern[]>();

						return fullSelector;
					},
					modifierValue: (name, fullSelector, patterns) => {
						expectTypeOf(patterns).toEqualTypeOf<ProcessedPattern[] | false>();

						return fullSelector;
					},
				},
			}],
		})).toHaveProperty('@morev/bem/selector-pattern');
	});

	it('Preserves narrow property violation contexts', () => {
		const defineRules = createDefineRules();

		expect(defineRules({
			'@morev/bem/no-block-properties': [true, {
				messages: {
					unexpected: (propertyName, selector, context, presetName) => {
						expectTypeOf(context).toEqualTypeOf<'block' | 'modifier'>();
						expectTypeOf(presetName).toEqualTypeOf<string | undefined>();

						return presetName === 'STACKING_CONTEXT' ? propertyName : undefined;
					},
				},
			}],
		})).toHaveProperty('@morev/bem/no-block-properties');
	});

	it('Accepts null and undefined as message results', () => {
		const defineRules = createDefineRules();

		expect(defineRules({
			'@morev/bem/no-grouped-entities': [true, {
				messages: {
					grouped: () => null,
					redeclared: () => undefined,
				},
			}],
		})).toHaveProperty('@morev/bem/no-grouped-entities');
	});

	describe('Diagnostics', () => {
		it('Rejects duplicate utility lists even when the shared list is empty', () => {
			const defineRules = createDefineRules({ utilityClasses: [] });
			const options = { utilityClasses: ['is-*'] };

			expect(() => defineRules({
				// @ts-expect-error The factory already defines utility classes for this rule.
				'@morev/bem/selector-pattern': [true, options],
			})).toThrow('Remove "utilityClasses" from "@morev/bem/selector-pattern"');
		});

		it('Rejects invalid utility lists and naming patterns', () => {
			// @ts-expect-error Shared utility entries must be class names or regular expressions.
			const invalid = createDefineRules({ utilityClasses: [42] });

			expect(invalid).toBeTypeOf('function');

			definePluginRules({
				// @ts-expect-error Local utilities require an array.
				'@morev/bem/no-side-effects': [true, { utilityClasses: 'is-*' }],
				// @ts-expect-error Only modifier values support false.
				'@morev/bem/selector-pattern': [true, { patterns: { utility: false } }],
			});
		});

		it('Rejects local separators when the factory supplies a convention', () => {
			const defineRules = createDefineRules({ separators: {} });
			const options = { separators: { modifier: '_' } };

			expect(() => defineRules({
				// @ts-expect-error The factory already defines the separators for this rule.
				'@morev/bem/no-side-effects': [true, options],
			})).toThrow('Remove "separators" from "@morev/bem/no-side-effects"');
		});

		it('Rejects unknown rule names', () => {
			const defineRules = createDefineRules({});

			expect(defineRules).toBeTypeOf('function');

			defineRules({
				// @ts-expect-error Unknown plugin rule names are rejected.
				'@morev/unknown/rule': true,
			});
		});

		it('Rejects invalid secondary options', () => {
			const defineRules = createDefineRules({});

			expect(defineRules).toBeTypeOf('function');

			defineRules({
				// @ts-expect-error `firstChild` accepts a boolean value.
				'@morev/bem/block-variable': [true, { firstChild: 'true' }],
			});
		});

		it('Rejects incompatible callback arguments and return values', () => {
			const defineRules = createDefineRules();

			expect(defineRules).toBeTypeOf('function');

			defineRules({
				// @ts-expect-error The rejected selector is a string.
				'@morev/bem/no-side-effects': [true, { messages: { rejected: (selector: number) => selector.toFixed(0) } }],
			});
			defineRules({
				// @ts-expect-error Numeric results are not valid message overrides.
				'@morev/bem/no-side-effects': [true, { messages: { rejected: () => 123 } }],
			});
			defineRules({
				// @ts-expect-error A resolver must return a string, a regular expression, null or undefined.
				'@morev/bem/selector-variable-pattern': [true, { resolve: () => 123 }],
			});
		});

		it('Rejects plugin config objects in rules', () => {
			const defineRules = createDefineRules({});

			expect(defineRules).toBeTypeOf('function');

			defineRules({
				// @ts-expect-error `defineRules` accepts a direct rule map, not a plugin config object.
				globals: {},
				// @ts-expect-error `defineRules` accepts a direct rule map, not a plugin config object.
				rules: {},
			});
		});

		it('Rejects unknown global options', () => {
			// @ts-expect-error Unknown plugin global options are rejected.
			const defineRules = createDefineRules({ unknown: true });

			expect(defineRules).toBeTypeOf('function');
		});

		it('Rejects invalid global separators', () => {
			// @ts-expect-error Unknown separator options are rejected.
			const defineRulesWithUnknownSeparator = createDefineRules({ separators: { unknown: '__' } });
			// @ts-expect-error Separator options accept string values.
			const defineRulesWithInvalidSeparator = createDefineRules({ separators: { element: true } });

			expect(defineRulesWithUnknownSeparator).toBeTypeOf('function');
			expect(defineRulesWithInvalidSeparator).toBeTypeOf('function');
		});
	});

	describe('Autocompletion', () => {
		it('Suggests schema-derived secondary options', () => {
			const completions = getTypeScriptCompletionNames(createSideEffectsSource(typeScriptCompletionMarker));

			expect(completions).toStrictEqual(expect.arrayContaining(['ignore', 'separators', 'utilityClasses', 'messages']));
		}, autocompleteTestTimeoutMs);

		it('Hides only the supplied utility option', () => {
			const source = createSideEffectsSource(typeScriptCompletionMarker, "{ utilityClasses: ['is-*'] }");
			const completions = getTypeScriptCompletionNames(source);

			expect(completions).toContain('separators');
			expect(completions).not.toContain('utilityClasses');
		}, autocompleteTestTimeoutMs);

		it('Hides local separators when the factory supplies a convention', () => {
			const source = createSideEffectsSource(typeScriptCompletionMarker, "{ separators: { modifier: '_' } }");
			const completions = getTypeScriptCompletionNames(source);

			expect(completions).toStrictEqual(expect.arrayContaining(['ignore', 'messages']));
			expect(completions).not.toContain('separators');
		}, autocompleteTestTimeoutMs);

		it('Suggests schema-derived separator options', () => {
			const completions = getTypeScriptCompletionNames(createSideEffectsSource(`separators: { ${typeScriptCompletionMarker} }`));

			expect(completions).toStrictEqual(expect.arrayContaining(['element', 'modifier', 'modifierValue']));
		}, autocompleteTestTimeoutMs);

		it('Suggests schema-derived message options', () => {
			const completions = getTypeScriptCompletionNames(createSideEffectsSource(`messages: { ${typeScriptCompletionMarker} }`));

			expect(completions).toStrictEqual(expect.arrayContaining(['rejected']));
		}, autocompleteTestTimeoutMs);

		it('Suggests and documents the mixed entity message callback', () => {
			const source = `
				import { defineRules } from './src/create-define-rules/index.ts';

				defineRules({
					'@morev/bem/no-mixed-entities': [true, {
						messages: { ${typeScriptCompletionMarker} },
					}],
				});
			`;

			expect(getTypeScriptCompletionNames(source)).toContain('mixed');

			const info = getTypeScriptQuickInfo(source.replace(typeScriptCompletionMarker,
				() => `${typeScriptCompletionMarker}mixed: (classes) => classes.join(', ')`));

			expect(ts.displayPartsToString(info?.documentation)).toContain('different BEM entities on the same DOM node');
		}, autocompleteTestTimeoutMs);

		it('Shows schema documentation when hovering over a configured option', () => {
			const info = getTypeScriptQuickInfo(`
				import { createDefineRules } from './src/create-define-rules/index.ts';

				const defineRules = createDefineRules();
				defineRules({
					'@morev/bem/selector-pattern': [true, {
						${typeScriptCompletionMarker}ignoreBlocks: ['ThirdParty'],
					}],
				});
			`);

			expect(ts.displayPartsToString(info?.documentation)).toContain('Block names to ignore completely');
			expect(info?.tags?.filter((tag) => tag.name === 'example')).toHaveLength(2);
			expect(ts.displayPartsToString(info?.tags?.find((tag) => tag.name === 'default')?.text)).toBe('[]');
		}, autocompleteTestTimeoutMs);

		it('Preserves ignore documentation and default', () => {
			const details = getTypeScriptCompletionDetails(createSideEffectsSource(typeScriptCompletionMarker), 'ignore');

			expect(ts.displayPartsToString(details?.documentation)).toContain('Selectors to ignore');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'default',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining('[]') })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves separators documentation and default', () => {
			const details = getTypeScriptCompletionDetails(createSideEffectsSource(typeScriptCompletionMarker), 'separators');

			expect(ts.displayPartsToString(details?.documentation)).toContain('BEM separators');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'default',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("element: '__'") })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves element separator documentation and default', () => {
			const details = getTypeScriptCompletionDetails(
				createSideEffectsSource(`separators: { ${typeScriptCompletionMarker} }`), 'element',
			);

			expect(ts.displayPartsToString(details?.documentation)).toContain('Separator between block and element');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'default',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("'__'") })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves modifier separator documentation and default', () => {
			const details = getTypeScriptCompletionDetails(
				createSideEffectsSource(`separators: { ${typeScriptCompletionMarker} }`), 'modifier',
			);

			expect(ts.displayPartsToString(details?.documentation)).toContain('Separator between block/element and modifier name');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'default',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("'--'") })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves modifier value separator documentation and default', () => {
			const details = getTypeScriptCompletionDetails(
				createSideEffectsSource(`separators: { ${typeScriptCompletionMarker} }`), 'modifierValue',
			);

			expect(ts.displayPartsToString(details?.documentation)).toContain('Separator between modifier name and modifier value');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'default',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("'_'") })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves rejected message documentation and parameter description', () => {
			const details = getTypeScriptCompletionDetails(
				createSideEffectsSource(`messages: { ${typeScriptCompletionMarker} }`), 'rejected',
			);

			expect(ts.displayPartsToString(details?.documentation)).toContain('Custom message for a rejected selector');
			expect(details?.tags).toStrictEqual(expect.arrayContaining([
				expect.objectContaining({
					name: 'param',
					text: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining('selector') })]),
				}),
			]));
		}, autocompleteTestTimeoutMs);

		it('Preserves the displayed callback parameter name', () => {
			const details = getTypeScriptCompletionDetails(createSideEffectsSource(`
				messages: { ${typeScriptCompletionMarker} }
			`), 'rejected');

			expect(ts.displayPartsToString(details?.displayParts)).toContain('(selector: string) => string | null | undefined');
		}, autocompleteTestTimeoutMs);

		it('Infers the consumer callback parameter from the schema', () => {
			const info = getTypeScriptQuickInfo(createSideEffectsSource(`
				messages: { rejected: (selector) => ${typeScriptCompletionMarker}selector }
			`));

			expect(ts.displayPartsToString(info?.displayParts)).toBe('(parameter) selector: string');
		}, autocompleteTestTimeoutMs);

		it('Suggests global options', () => {
			const completions = getTypeScriptCompletionNames(`
				import { createDefineRules } from './src/create-define-rules/index.ts';

				createDefineRules({ ${typeScriptCompletionMarker} });
			`);

			expect(completions).toStrictEqual(expect.arrayContaining(['separators', 'utilityClasses']));
		}, autocompleteTestTimeoutMs);

		it('Suggests separator options', () => {
			const completions = getTypeScriptCompletionNames(`
				import { createDefineRules } from './src/create-define-rules/index.ts';

				createDefineRules({
					separators: { ${typeScriptCompletionMarker} },
				});
			`);

			expect(completions).toStrictEqual(expect.arrayContaining([
				'element',
				'modifier',
				'modifierValue',
			]));
		}, autocompleteTestTimeoutMs);

		it('Suggests rule names', () => {
			const completions = getTypeScriptCompletionNames(`
				import { createDefineRules } from './src/create-define-rules/index.ts';

				const defineRules = createDefineRules({});
				defineRules({ ${typeScriptCompletionMarker} });
			`);

			expect(completions).toStrictEqual(expect.arrayContaining([
				'"@morev/bem/block-variable"',
				'"@morev/bem/no-unused-variables"',
			]));
			expect(completions).not.toStrictEqual(expect.arrayContaining([
				'globals',
				'rules',
			]));
		}, autocompleteTestTimeoutMs);

		it('Suggests rule secondary options', () => {
			const completions = getTypeScriptCompletionNames(`
				import { createDefineRules } from './src/create-define-rules/index.ts';

				const defineRules = createDefineRules({});
				defineRules({
					'@morev/bem/block-variable': [true, { ${typeScriptCompletionMarker} }],
				});
			`);

			expect(completions).toStrictEqual(expect.arrayContaining([
				'firstChild',
				'interpolation',
				'messages',
				'name',
				'replaceBlockName',
				'separators',
			]));
			expect(completions).not.toStrictEqual(expect.arrayContaining([
				'disableFix',
				'message',
				'reportDisables',
				'severity',
				'url',
			]));
		}, autocompleteTestTimeoutMs);
	});
});
