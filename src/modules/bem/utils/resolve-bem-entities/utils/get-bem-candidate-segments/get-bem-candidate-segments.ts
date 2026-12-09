import { isEmpty } from '@morev/utils';
import type parser from 'postcss-selector-parser';

/**
 * Creates a buffer to accumulate nodes between combinators.
 * A class can appear literally or be supplied by a Sass interpolation.
 *
 * @returns   Methods to append nodes and flush the current candidate segment.
 */
const createCandidateStore = () => {
	let buffer: parser.Node[] = [];

	const push = (node: parser.Node) => { buffer.push(node); };

	const flush = (): parser.Node[] | null => {
		const segment = buffer;
		buffer = [];
		const hasCandidate = segment.some((node) =>
			node.type === 'class' || (node.type === 'tag' && node.value.startsWith('#{')));
		return hasCandidate ? segment : null;
	};

	return { push, flush };
};

/**
 * Splits a flat selector node list into segments that are potential BEM candidates.
 *
 * A segment is:
 * - a compound that includes a class or a possible interpolated class;
 * - a nesting selector followed by tag/class/attribute/id/pseudo nodes.
 *
 * Example: \
 * `.block.block--active section h3.section-title` \
 * `[ ['.block', '.block--active'], ['h3', '.section-title'] ]`
 *
 * @param   nodes   A flat list of parsed selector nodes from `postcss-selector-parser`.
 *
 * @returns         Array of Node arrays, each representing
 *                  a potentially BEM-relevant segment, sorted by source order.
 */
export const getBemCandidateSegments = (nodes: parser.Node[]): parser.Node[][] => {
	if (isEmpty(nodes)) return [];

	const result: parser.Node[][] = [];
	let i = 0;

	// Stores candidates between combinators until flush is needed
	const candidates = createCandidateStore();

	while (i < nodes.length) {
		const node = nodes[i];

		// Flush accumulated segment when
		// combinator (space, >, +, etc) is reached.
		if (node.type === 'combinator') {
			const flushed = candidates.flush();
			flushed && result.push(flushed);
			i++;
			continue;
		}

		// Handle nesting selector (`&`) and gather related compound nodes
		if (node.type === 'nesting' || (node.type === 'tag' && node.value === '#{&}')) {
			const segment: parser.Node[] = [node];
			i++;

			// Collect immediately following compound nodes
			// (e.g. `__element`, `::after`)
			while (i < nodes.length) {
				const next = nodes[i];
				// eslint-disable-next-line unicorn/no-break-in-nested-loop -- Better for maintainability
				if (next.type === 'combinator') break;

				// Include common compound types - class selectors can appear in any position,
				// e.g. `div[data]#id.class` is valid, and additional nodes may be useful
				// for more precise rule validation
				if (['tag', 'class', 'pseudo', 'attribute', 'id', 'nesting'].includes(next.type)) {
					segment.push(next);
				}

				// Recursively extract from nested pseudo-selectors like `:has(.foo)`
				if ((next.type === 'pseudo' || next.type === 'selector') && !isEmpty(next.nodes)) {
					/* eslint-disable max-depth -- No way */
					for (const subSelector of next.nodes) {
						if ('nodes' in subSelector) {
							const innerSegments = getBemCandidateSegments(subSelector.nodes);
							result.push(...innerSegments);
						}
					}
					/* eslint-enable max-depth */
				}

				i++;
			}

			if (segment.length > 0) {
				result.push(segment);
			}

			continue;
		}

		// Recursively extract segments from pseudo-selectors.
		// Functional pseudo-classes like `:is(.the-component)`
		// are valid and may contain BEM-meaningful parts.
		if (node.type === 'pseudo' && 'nodes' in node && Array.isArray(node.nodes)) {
			for (const subSelector of node.nodes) {
				const innerSegments = getBemCandidateSegments(subSelector.nodes);
				result.push(...innerSegments);
			}
		}

		// Accumulate regular node as part of the current segment
		candidates.push(node);
		i++;
	}

	// Final flush after loop to catch trailing segment
	const remainingNodes = candidates.flush();
	remainingNodes && result.push(remainingNodes);

	// Sort segments by their original position in the selector.
	// Without this, nested selectors (e.g. inside `:not(...)`) may appear
	// before the main context, which breaks the expected document order.
	return result.sort((a, b) => a[0].sourceIndex - b[0].sourceIndex);
};
