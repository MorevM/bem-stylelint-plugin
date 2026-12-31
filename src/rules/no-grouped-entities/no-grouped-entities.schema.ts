import { isUndefined } from '@morev/utils';
import * as v from 'valibot';
import { vMessage, vReadonly, vSeparatorsSchema, vUtilityClassesSchema } from '#modules/rule-utils';
import { normalizeAllowedBranch } from './utils/normalize-allowed-branch/normalize-allowed-branch.ts';

const vRelativeBranch = v.pipe(
	v.string(),
	v.trim(),
	v.rawTransform(({ dataset, addIssue, NEVER }) => {
		const branch = normalizeAllowedBranch(dataset.value);
		if (!isUndefined(branch)) return branch;
		addIssue({ message: 'Use one local selector branch with & as its BEM base' });
		return NEVER;
	}),
);
const vBranchAlternatives = v.pipe(vReadonly(v.array(vRelativeBranch)), v.minLength(1));
const vRequiredBranches = v.pipe(vReadonly(v.array(v.union([vRelativeBranch, vBranchAlternatives]))), v.minLength(1));
const vBranchCount = v.pipe(v.number(), v.integer(), v.minValue(1));
const vAllowGroups = vReadonly(v.array(v.union([
	v.pipe(vRequiredBranches, v.transform((equals) => ({ equals }))),
	v.strictObject({
		/**
		 * Required branches that make up the complete selector list.
		 */
		equals: vRequiredBranches,
	}),
	v.pipe(
		v.strictObject({
			/**
			 * Required branches. Other local branches may also appear in the group.
			 */
			includes: vRequiredBranches,

			/**
			 * Maximum total number of distinct branches in the group.
			 */
			maxSize: v.optional(vBranchCount),
		}),
		v.check(({ includes, maxSize }) => isUndefined(maxSize) || maxSize >= includes.length,
			'maxSize must accommodate every required branch'),
	),
])));

/**
 * Allowed local selector sets with shorthand and branch conditions normalized.
 */
export type AllowedGroups = v.InferOutput<typeof vAllowGroups>;

export const schema = {
	primary: v.literal(true),
	secondary: v.optional(
		v.object({
			/**
			 * Whether to reject every selector list that targets different BEM entities.
			 * Default mode checks local states and modifiers of one block or element by their full selectors.
			 *
			 * @default false
			 */
			strict: v.optional(v.boolean(), false),

			/**
			 * Selector lists allowed in both modes. Use `&` for the shared BEM block or element.
			 * Name elements explicitly, such as `&__label`, to match relative to their block.
			 * An array is shorthand for `equals`. A nested array offers alternatives for one branch.
			 */
			allowGroups: v.optional(vAllowGroups, []),

			/**
			 * Controls how Stylelint fixes grouped declarations.
			 */
			autofix: v.optional(v.strictObject({
				/**
				 * Merge shared declarations in source order.
				 * In strict mode, also create separate rules for branches without an existing owner.
				 *
				 * @default false
				 */
				enabled: v.optional(v.boolean(), false),
			})),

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
				 * Custom message for a BEM entity grouped with another declaration owner.
				 *
				 * @param   target   Reported selector branch, or its entity name if it expands to multiple selectors.
				 * @param   owner    First BEM selector branch, or its entity name if it expands to multiple selectors.
				 *
				 * @returns          The error message to report.
				 */
				grouped: v.optional(vMessage(
					[v.string(), v.string()] as [target: v.StringSchema<undefined>, owner: v.StringSchema<undefined>],
				)),

				/**
				 * Custom message for a declaration that occurs both inside and outside a selector group.
				 *
				 * @param   target   Authored selector branch or canonical BEM entity.
				 * @param   line     Line of the matching external declaration.
				 *
				 * @returns          The error message to report.
				 */
				redeclared: v.optional(vMessage(
					[v.string(), v.number()] as [target: v.StringSchema<undefined>, line: v.NumberSchema<undefined>],
				)),
			})),
		}),
	),
};
