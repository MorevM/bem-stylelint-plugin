import * as v from 'valibot';
import { vMessage, vReadonly, vSeparatorsSchema, vUtilityClassesSchema } from '#modules/rule-utils';

const classesSchema = vReadonly(v.array(v.string()));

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
				 * Custom message for different BEM entities on the same DOM node.
				 *
				 * @param   classes   First resolved class selector for each distinct block or element, in source order.
				 *
				 * @returns           The error message to report.
				 */
				mixed: v.optional(vMessage([classesSchema] as [classes: typeof classesSchema])),
			})),
		}),
	),
};
