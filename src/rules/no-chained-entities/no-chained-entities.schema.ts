import * as v from 'valibot';
import { vMessage, vSeparatorsSchema, vUtilityClassesSchema } from '#modules/rule-utils';

export const schema = {
	primary: v.literal(true),
	secondary: v.optional(
		v.object({
			/**
			 * Controls how Stylelint fixes split BEM names in SCSS.
			 */
			autofix: v.optional(v.strictObject({
				/**
				 * Move trailing nested rules up one level and join their selector fragments.
				 *
				 * @default false
				 */
				enabled: v.optional(v.boolean(), false),

				/**
				 * Remove parents left empty by the move when autofix is enabled.
				 *
				 * @default false
				 */
				removeEmptyParents: v.optional(v.boolean(), false),
			})),

			/**
			 * BEM separators used to distinguish blocks, elements, modifiers, and modifier values.
			 * This allows the rule to work correctly with non-standard BEM naming conventions.
			 *
			 * @default { element: '__', modifier: '--', modifierValue: '_' }
			 */
			separators: vSeparatorsSchema,

			/**
			 * Exact names, wildcard strings and regular expressions for utility classes.
			 * Matches the full resolved name without the dot, before BEM parsing.
			 *
			 * @default []
			 */
			utilityClasses: vUtilityClassesSchema,

			/**
			 * Custom message functions for each violation type.
			 * If provided, overrides the default error messages.
			 */
			messages: v.optional(v.strictObject({
				/**
				 * Custom message for chained BEM block violations.
				 *
				 * @param   actual     Actual BEM selector found in the source code.
				 * @param   expected   Expected BEM selector.
				 *
				 * @returns            Error message.
				 */
				block: v.optional(vMessage(
					[v.string(), v.string()] as [actual: v.StringSchema<undefined>, expected: v.StringSchema<undefined>],
				)),

				/**
				 * Custom message for chained BEM element violations.
				 *
				 * @param   actual     Actual BEM selector found in the source code.
				 * @param   expected   Expected BEM selector.
				 *
				 * @returns            Error message.
				 */
				element: v.optional(vMessage(
					[v.string(), v.string()] as [actual: v.StringSchema<undefined>, expected: v.StringSchema<undefined>],
				)),

				/**
				 * Custom message for chained BEM modifier violations.
				 *
				 * @param   actual     Actual BEM selector found in the source code.
				 * @param   expected   Expected BEM selector.
				 *
				 * @returns            Error message.
				 */
				modifierName: v.optional(vMessage(
					[v.string(), v.string()] as [actual: v.StringSchema<undefined>, expected: v.StringSchema<undefined>],
				)),

				/**
				 * Custom message for chained BEM modifier value violations.
				 *
				 * @param   actual     Actual BEM selector found in the source code.
				 * @param   expected   Expected BEM selector.
				 *
				 * @returns            Error message.
				 */
				modifierValue: v.optional(vMessage(
					[v.string(), v.string()] as [actual: v.StringSchema<undefined>, expected: v.StringSchema<undefined>],
				)),
			})),
		}),
	),
};
