import { isNullish } from '@morev/utils';
import parseValue from 'postcss-value-parser';
import { normalizeSassMemberName } from '../normalize-sass-member-name/normalize-sass-member-name.ts';
import type { Node as ValueNode } from 'postcss-value-parser';
import type { ResolvedSassValue, SassVariableBindings } from '../types.ts';

const SIMPLE_INTERPOLATION_REGEXP = /#{\s*(?:&|\$[\w-]+)\s*}/g;

/**
 * Resolves a word literal that may contain one or more Sass interpolations of the form `#{...}`.
 *
 * Note: This is a narrow, deterministic resolver intended for lint-time constant folding.
 * It does not attempt to parse full Sass expression grammar inside `#{...}`.
 *
 * @example
 * resolveWordWithInterpolations('#{$b}__link', { '$b': '.block' }) // '.block__link'
 *
 * @param   word          A single word token value that may contain `#{...}` segments.
 * @param   sourceIndex   Start of the word in the authored value.
 * @param   variables     Map of known variables (including '&') to their concrete string values.
 *
 * @returns               The word with all simple interpolations substituted, or null if any interpolation is unsupported.
 */
const resolveWordWithInterpolations = (
	word: string,
	sourceIndex: number,
	variables: SassVariableBindings,
): ResolvedSassValue | null => {
	// Very narrow parser: allow only #{<single-token>} where token is `$var` or `&`
	// e.g. "#{$b}", "#{&}"
	const re = /#{([^}]+)}/g;

	let out = '';
	const literalRanges: ResolvedSassValue['literalRanges'] = [];
	let reference: ResolvedSassValue['reference'] = null;
	let lastIndex = 0;
	for (let m = re.exec(word); m; m = re.exec(word)) {
		const literal = word.slice(lastIndex, m.index);
		if (literal) {
			literalRanges.push([out.length, out.length + literal.length, sourceIndex + lastIndex]);
			out += literal;
		}
		const inner = m[1].trim();

		// Disallow anything complex inside interpolation
		if (!(inner === '&' || inner.startsWith('$'))) return null;
		if (m.index === 0 && m[0].length === word.length) {
			reference = inner === '&' ? 'self' : 'variable';
		}

		const replacement = variables[normalizeSassMemberName(inner)];
		if (isNullish(replacement)) return null;

		out += replacement;
		lastIndex = m.index + m[0].length;
	}

	const trailingLiteral = word.slice(lastIndex);
	if (trailingLiteral) {
		literalRanges.push([out.length, out.length + trailingLiteral.length, sourceIndex + lastIndex]);
		out += trailingLiteral;
	}

	// If after substitution we still have an unmatched "#{", bail out
	if (out.includes('#{')) return null;

	return { value: out, literalRanges, reference };
};

/**
 * Resolves a single operand token into a plain string or returns null if it is not a simple string operand.
 *
 * @param   node        A single normalized token that is expected to represent an operand.
 * @param   variables   Map of known variables (including '&') to their concrete string values.
 *
 * @returns             Resolved string for the operand, or `null` if the operand is not statically resolvable.
 */
const resolveOperand = (node: ValueNode, variables: SassVariableBindings): ResolvedSassValue | null => {
	if (node.type !== 'string' && node.type !== 'word') return null;
	if (node.type === 'word') {
		if (node.value === '+') return null;
		if (node.value.startsWith('$') || node.value === '&') {
			const value = variables[normalizeSassMemberName(node.value)];
			return isNullish(value)
				? null
				: { value, literalRanges: [], reference: node.value === '&' ? 'self' : 'variable' };
		}
	}
	const sourceIndex = node.sourceIndex + (node.type === 'string' ? 1 : 0);
	return node.value.includes('#{')
		? resolveWordWithInterpolations(node.value, sourceIndex, variables)
		: { value: node.value, literalRanges: [[0, node.value.length, sourceIndex]], reference: null };
};

/**
 * Normalizes a token stream from `postcss-value-parser` for Sass-style string concatenation.
 *
 * Why:
 * `postcss-value-parser` does not emit a `word` token for `+` when it is glued to another word,
 * e.g. `$b+'__x'` becomes [{ type: 'word', value: '$b+' }, { type: 'string', value: '__x' }].
 * Our resolver expects a `word` with `+` value regardless of whitespace.
 *
 * @param   nodes   Value nodes to normalize.
 *
 * @returns         A list of tokens where each `+` between words becomes a `{ type: 'word', value: '+' }`.
 */
const normalizeTokens = (nodes: ValueNode[]): ValueNode[] => {
	const tokens: ValueNode[] = [];

	for (const node of nodes) {
		if (node.type === 'word' && node.value.includes('+')) {
			for (const match of node.value.matchAll(/[^+]+|\+/g)) {
				const sourceIndex = node.sourceIndex + match.index;
				tokens.push({ ...node, value: match[0], sourceIndex, sourceEndIndex: sourceIndex + match[0].length });
			}
			continue;
		}

		tokens.push(node);
	}

	return tokens;
};

/**
 * Joins resolved operands without losing the source offsets of their literal fragments.
 *
 * @param   result   Value assembled so far.
 * @param   part     Next resolved operand.
 */
const appendOperand = (result: ResolvedSassValue, part: ResolvedSassValue) => {
	const offset = result.value.length;
	for (const [start, end, sourceIndex] of part.literalRanges) {
		result.literalRanges.push([start + offset, end + offset, sourceIndex]);
	}
	result.value += part.value;
};

/**
 * Resolves a Sass value to a plain string when it consists only of
 * known strings, variables, and simple interpolations.
 *
 * Supported:
 * - String literals: 'foo', "bar", bare words like `.block` or `__link`
 * - Variables (including '&'): `$b`, `&` — must have a known binding
 * - Concatenation with `+`: `$b + '__link' + '--active'`
 * - Interpolations inside a word: `#{$b}__link`, `#{&}--active`
 *
 * Not supported (returns `null`):
 * - Any function calls: `my-func($x)`, `darken($c, 10%)`, `str-slice(...)`
 * - Any operators except `+` used for string concatenation
 * - Interpolation containing anything other than a single variable or `&`
 * - Unknown variables (missing or mapped to `null`)
 *
 * @param   value       Sass value to resolve.
 * @param   variables   Statically known variable bindings.
 *
 * @returns             Resolved value with literal provenance, or `null` when resolution is unsafe.
 */
export const resolveSassValueWithMeta = (
	value: string,
	variables: SassVariableBindings,
): ResolvedSassValue | null => {
	const normalizedVariables = Object.fromEntries(
		Object.entries(variables).map(([name, variableValue]) => {
			return [normalizeSassMemberName(name), variableValue];
		}),
	);
	// Keep spaced interpolation in one parser word without moving any source offsets.
	const masked = value.replaceAll(SIMPLE_INTERPOLATION_REGEXP, (match) => match.replaceAll(/\s/g, '_'));
	const valueNodes = parseValue(masked).nodes.filter((node) => node.type !== 'comment');
	if (masked !== value) {
		for (const node of valueNodes) {
			if (node.type !== 'word' && node.type !== 'string') continue;
			const start = node.sourceIndex + (node.type === 'string' ? 1 : 0);
			node.value = value.slice(start, start + node.value.length);
		}
	}
	const tokens = normalizeTokens(valueNodes);
	const hasExplicitConcatenation = tokens
		.some((token) => token.type === 'word' && token.value === '+');

	if (!hasExplicitConcatenation) {
		let hasOperand = false;
		const pendingSpaces: ValueNode[] = [];
		const result: ResolvedSassValue = { value: '', literalRanges: [], reference: null };

		for (const token of tokens) {
			if (token.type === 'space') {
				if (hasOperand) pendingSpaces.push(token);
				continue;
			}
			if (token.type === 'word' && ['-', '*', '%'].includes(token.value)) return null;

			const part = resolveOperand(token, normalizedVariables);
			if (part === null) return null;
			for (const space of pendingSpaces) {
				result.literalRanges.push([
					result.value.length,
					result.value.length + space.value.length,
					space.sourceIndex,
				]);
				result.value += space.value;
			}
			pendingSpaces.length = 0;
			appendOperand(result, part);
			result.reference = hasOperand ? null : part.reference;
			hasOperand = true;
		}

		return hasOperand ? result : null;
	}

	const tokensWithoutSpaces = tokens.filter((token) => token.type !== 'space');

	let isExpectingOperand = true;
	const acc: ResolvedSassValue = { value: '', literalRanges: [], reference: null };

	for (const token of tokensWithoutSpaces) {
		if (isExpectingOperand) {
			const part = resolveOperand(token, normalizedVariables);
			if (part === null) return null;
			appendOperand(acc, part);
			isExpectingOperand = false;
			continue;
		}

		// Expect a `+` between operands
		if (token.type === 'word' && token.value === '+') {
			isExpectingOperand = true;
			continue;
		}

		// Anything else between operands is not a simple concatenation
		return null;
	}

	// Trailing `+` without an operand
	// Actually invalid scenario in terms of SASS, but should be handled.
	if (isExpectingOperand) return null;

	return acc;
};

export const resolveSassValue = (
	value: string,
	variables: SassVariableBindings,
): string | null => resolveSassValueWithMeta(value, variables)?.value ?? null;
