import { isDeclaration } from '#modules/postcss';
import { isSimpleSassVariableName } from '#modules/sass';
import { parseSelectors, resolveVariableDeclarations } from '#modules/selectors';
import type { AtRule, Root, Rule } from 'postcss';
import type { BemEntityPart } from '#modules/bem';
import type { ResolvedSassValue } from '#modules/sass';

const SASS_NUMBER = /^[+-]?(?:\d*\.\d+|\d+)(?:[a-z]+|%)?$/i;

/**
 * Maps the authored portions of a BEM name into a declaration value.
 * An alias or a name inherited entirely from another selector has no local range.
 *
 * @param   start      Start of the name in the resolved value.
 * @param   end        Exclusive end of the name.
 * @param   literals   Literal spans contributed by this declaration.
 * @param   offset     Value offset within the declaration.
 *
 * @returns            Range covering the written part of the name, if any.
 */
export const getLiteralRange = (
	start: number, end: number,
	literals: ResolvedSassValue['literalRanges'],
	offset: number,
): BemEntityPart['sourceRange'] => {
	let range: BemEntityPart['sourceRange'];
	for (const [from, to, sourceIndex] of literals) {
		if (end <= from) break;
		if (start >= to) continue;
		const base = offset + sourceIndex - from;
		range = [range?.[0] ?? base + Math.max(start, from), base + Math.min(end, to)];
	}
	return range;
};

/**
 * Finds simple class selectors stored in Sass variables.
 * Diagnostics belong to the declaration that authored the name, not to its consumers.
 *
 * @param   owner   Container owning the variable declarations.
 *
 * @returns         Resolved class nodes with their declaration and literal source locations.
 */
export const getSelectorDeclarations = (owner: Root | Rule | AtRule) => {
	// Numbers can contribute to another selector, but cannot themselves be class selectors.
	const hasCandidate = owner.nodes?.some((node) =>
		isDeclaration(node) && isSimpleSassVariableName(node.prop) && !SASS_NUMBER.test(node.value.trim()));
	if (!hasCandidate) return [];
	const declarations = resolveVariableDeclarations(owner, { allowAmbiguousOwner: true })?.declarations ?? [];

	return declarations.flatMap(({ declaration, resolved }) => {
		// Exclude decimal numbers and units such as `.5s`, which Sass treats as numeric values.
		if (!resolved?.literalRanges.length || !/^\.(?!-?\d)/.test(resolved.value)) return [];

		const branches = parseSelectors(resolved.value);
		const [nodes] = branches;
		if (branches.length !== 1 || nodes.length !== 1 || nodes[0].type !== 'class') return [];

		const offset = declaration.prop.length + (declaration.raws.between ?? ':').length;
		return [{ declaration, classNode: nodes[0], literals: resolved.literalRanges, offset }];
	});
};
