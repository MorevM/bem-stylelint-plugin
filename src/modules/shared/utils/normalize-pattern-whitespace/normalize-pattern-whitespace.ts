import selectorParser from 'postcss-selector-parser';
import valueParser from 'postcss-value-parser';
import { toAsciiLowerCase } from '../to-ascii-lower-case/to-ascii-lower-case.ts';

const parser = selectorParser();

// Both CSS parsers can treat a hex escape's terminating space as formatting.
// Keep escaped whitespace in the token it belongs to while normalizing the surrounding CSS.
const preserveEscapes = (value: string, normalize: (source: string) => string) => {
	if (!/[\t\n\f\r ]/u.test(value)) return value;
	if (!value.includes('\\')) return normalize(value);

	let marker = '\u{E000}';
	while (value.includes(marker)) marker += '\u{E000}';

	const escapes: string[] = [];
	const source = value.replaceAll(/\\(?:[\da-f]{1,6}(?:\r\n|[\t\n\f\r ])?|\r\n|.)/gisu, (escape) => {
		escapes.push(escape);
		return `${marker}${escapes.length - 1}${marker}`;
	});

	return normalize(source).replaceAll(new RegExp(`${marker}(\\d+)${marker}`, 'gu'), (_, index: string) => {
		return escapes[Number(index)];
	});
};

const compactSelector = (value: string) => {
	try {
		return parser.processSync(value, { lossless: false });
	} catch {
		// A wildcard pattern may contain only part of a selector.
		return value;
	}
};

const isRangeSpacing = (node: valueParser.Node, index: number, nodes: valueParser.Node[]) => {
	if (node.type !== 'space') return false;

	const before = nodes[index - 1];
	const after = nodes[index + 1];
	const hasOperatorBefore = before?.type === 'word' && /[<=>]$/u.test(before.value);
	const hasOperatorAfter = after?.type === 'word' && /^[<=>]/u.test(after.value);
	// Whitespace between two delimiters keeps them distinct, as in "> =".
	return hasOperatorBefore !== hasOperatorAfter;
};

/**
 * Normalizes selector formatting while preserving descendant combinators and CSS escapes.
 *
 * @param   value   Selector or plain selector pattern.
 *
 * @returns         Selector text for string matching.
 */
export const normalizeSelectorWhitespace = (value: string) => preserveEscapes(value, compactSelector);

/**
 * Normalizes at-rule parameters according to their value or embedded selector syntax.
 *
 * @param   value        Parameters or plain parameter pattern.
 * @param   atRuleName   At-rule whose grammar applies to the parameters.
 *
 * @returns              Parameter text for string matching.
 */
export const normalizeParameterWhitespace = (value: string, atRuleName: string) => preserveEscapes(value, (source) => {
	const name = toAsciiLowerCase(atRuleName);
	if (['nest', 'page', 'custom-selector'].includes(name) || (name === 'at-root' && !source.startsWith('('))) {
		return compactSelector(source);
	}

	const hasRanges = name === 'media' || name === 'container';
	const hasValueDividers = hasRanges || ['supports', 'include', 'at-root'].includes(name);
	const stringify = (node: valueParser.Node): string | undefined => {
		if (node.type === 'space') return ' ';
		if (node.type === 'div') {
			if (node.value === ',' || hasValueDividers) return node.value;
			// Custom at-rules define their own grammar for colons and slashes.
			return `${node.before ? ' ' : ''}${node.value}${node.after ? ' ' : ''}`;
		}
		if (node.type !== 'function') return;

		const isSelector = toAsciiLowerCase(node.value) === 'selector' || (name === 'scope' && !node.value);
		let body: string;
		if (isSelector) {
			body = compactSelector(valueParser.stringify(node.nodes));
		} else if (hasRanges && !node.value) {
			const parts = node.nodes.filter((part, index, nodes) => !isRangeSpacing(part, index, nodes));
			body = valueParser.stringify(parts, stringify);
		} else {
			body = valueParser.stringify(node.nodes, stringify);
		}
		return `${node.value}(${body}${node.unclosed ? '' : ')'}`;
	};
	return valueParser.stringify(valueParser(source).nodes, stringify).replaceAll(/^ | $/gu, '');
});
