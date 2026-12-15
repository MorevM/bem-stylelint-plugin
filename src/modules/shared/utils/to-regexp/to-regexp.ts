import { escapeRegExp, isRegExp } from '@morev/utils';
import { parseRegExpFromString } from '../parse-regexp-from-string/parse-regexp-from-string.ts';

/**
 * Options for compiling plain string patterns.
 */
type Options = {
	/**
	 * Interpret an unescaped asterisk as a wildcard.
	 */
	allowWildcard: boolean;
};

const stringToRegExp = (value: string, allowWildcard: boolean, normalize = (text: string) => text) => {
	if (!allowWildcard || !value.includes('*')) return new RegExp(`^${escapeRegExp(normalize(value))}$`);

	// A CSS parser needs to see the literal asterisk in syntax such as [title*="text"].
	// Remember which asterisks are wildcards before removing the configuration-level escapes.
	const asterisks: string[] = [];
	const literal = value.replaceAll(/\\?\*/gu, (token) => {
		asterisks.push(token === '*' ? '.*' : '\\*');
		return '*';
	});
	const source = normalize(literal).split('*').map((part, index) => {
		return escapeRegExp(part) + (asterisks[index] ?? '');
	}).join('');

	return new RegExp(`^${source}$`);
};

const parseExpression = (value: string | RegExp) => {
	// Copy user expressions so searches never write to shared or frozen configuration objects.
	if (isRegExp(value)) return new RegExp(value.source, value.flags);

	const match = parseRegExpFromString(value);
	return match ? new RegExp(match.pattern, match.flags) : value;
};

/**
 * Converts exact strings, optional wildcards, and string-form expressions to regular expressions.
 * Supplied expressions are copied with their flags and a fresh `lastIndex` to isolate consumer state.
 * Use `input.search(expression) !== -1` for independent checks with global or sticky expressions.
 *
 * @param   value         Pattern to normalize.
 * @param   userOptions   Whether plain strings support wildcards.
 *
 * @returns               An independent regular expression for this consumer.
 */
export const toRegExp = (value: string | RegExp, userOptions?: Partial<Options>) => {
	const pattern = parseExpression(value);
	return isRegExp(pattern) ? pattern : stringToRegExp(pattern, userOptions?.allowWildcard ?? false);
};

/**
 * Matches plain wildcard patterns against normalized CSS and explicit expressions against the original text.
 *
 * @param   patterns    Configured strings and regular expressions.
 * @param   normalize   Whitespace normalization for the CSS syntax being matched.
 *
 * @returns             A predicate for candidate selectors or at-rule parameters.
 */
export const createPatternMatcher = (patterns: Array<string | RegExp>, normalize: (value: string) => string) => {
	const expressions: RegExp[] = [];
	const stringPatterns: RegExp[] = [];

	for (const value of patterns) {
		const pattern = parseExpression(value);
		if (isRegExp(pattern)) expressions.push(pattern);
		else stringPatterns.push(stringToRegExp(pattern, true, normalize));
	}

	return (value: string) => {
		if (expressions.some((expression) => value.search(expression) !== -1)) return true;
		if (!stringPatterns.length) return false;

		const normalized = normalize(value);
		return stringPatterns.some((expression) => normalized.search(expression) !== -1);
	};
};
