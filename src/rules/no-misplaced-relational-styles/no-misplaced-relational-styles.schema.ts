import * as v from 'valibot';
import { vMessage, vSeparatorsSchema, vUtilityClassesSchema } from '#modules/rule-utils';

const vMisplaced: v.GenericSchema<
	(target: string, owner: string | undefined, targetLine?: number) => string | null | undefined
> = vMessage([v.string(), v.union([v.string(), v.undefined()]), v.optional(v.number())]);

export const schema = {
	primary: v.literal(true),
	secondary: v.optional(
		v.object({
			/**
			 * BEM separators used to distinguish blocks, elements, modifiers, and modifier values.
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
			 * Custom message functions for rule violations.
			 */
			messages: v.optional(v.strictObject({
				/**
				 * Custom message for relational styles declared outside their target BEM entity.
				 *
				 * @param   target       Target BEM entity.
				 * @param   owner        BEM entity that currently owns the styles, if any.
				 * @param   targetLine   1-based line of the target's explicit declaration in this stylesheet, if any.
				 *
				 * @returns              The error message to report.
				 */
				misplaced: v.optional(vMisplaced),
			})),
		}),
	),
};
