import type { ResolvedSelectorReplacement } from '#modules/selectors';

/**
 * Converts indices in the decoded class name to offsets in its CSS spelling.
 * A hexadecimal escape can include whitespace and can represent a surrogate pair.
 *
 * @param   raw     Escaped name from the selector parser.
 * @param   start   Start of the decoded BEM part.
 * @param   end     Exclusive end of the decoded BEM part.
 *
 * @returns         Half-open range in the raw name, excluding the class dot.
 */
export const getRawClassRange = (raw: string, start: number, end: number): [number, number] => {
	let rawStart = start;
	let rawEnd = end;
	let shift = 0;
	for (const match of raw.matchAll(/\\(?:([\da-f]{1,6})(?:\r\n|[\t\n\f\r ])?|.)/giu)) {
		const decodedStart = match.index - shift;
		if (decodedStart >= end) break;
		const codePoint = Number.parseInt(match[1], 16);
		const decodedLength = match[1]
			? (codePoint > 0xFFFF && codePoint <= 0x10FFFF ? 2 : 1)
			: match[0].length - 1;
		const extra = match[0].length - decodedLength;
		if (decodedStart < start) rawStart += extra;
		rawEnd += extra;
		shift += extra;
	}
	return [rawStart, rawEnd];
};

/**
 * Maps a resolved name back to its spelling in the selector.
 * Parts supplied entirely by a parent or variable have no spelling at the use site.
 *
 * @param   start          First character of the name in the resolved selector.
 * @param   end            Exclusive end of the name.
 * @param   replacements   Ordered substitutions for this selector branch.
 * @param   offset         Start of the branch in the rule header.
 *
 * @returns                Range in the rule header, if the selector authored any part of the name.
 */
export const getPartSourceRange = (
	start: number, end: number, replacements: ResolvedSelectorReplacement[], offset: number,
): [number, number] | undefined => {
	let sourceStart = start;
	let sourceEnd = end;
	for (const { resolvedRange: [from, to], sourceRange: [before, after] } of replacements) {
		if (end <= from) break;
		if (start >= from && end <= to) return;

		const shift = (after - before) - (to - from);
		if (start >= to) sourceStart += shift;
		else if (start >= from) sourceStart = before;
		sourceEnd = end >= to ? sourceEnd + shift : after;
	}
	return [offset + sourceStart, offset + sourceEnd];
};
