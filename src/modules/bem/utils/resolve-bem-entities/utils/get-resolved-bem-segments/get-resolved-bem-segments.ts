import { parseSelectors, resolveSelectorSourceIndex } from '#modules/selectors';
import { extractSelectorSegment } from '../extract-selector-segment/extract-selector-segment.ts';
import { getBemCandidateSegments } from '../get-bem-candidate-segments/get-bem-candidate-segments.ts';
import type { ResolvedSelector } from '#modules/selectors';

/**
 * Finds the resolved compound for each potential BEM segment in the source branch.
 *
 * @param   selector   Branch with its ordered Sass and nesting replacements.
 *
 * @returns            Resolved compounds in source order.
 */
export const getResolvedBemSegments = (selector: ResolvedSelector) => {
	const sourceNodes = parseSelectors(selector.source)[0];
	const resolvedNodes = selector.resolved === selector.source ? sourceNodes : parseSelectors(selector.resolved)[0];
	if (!sourceNodes || !resolvedNodes) return [];

	const segments = getBemCandidateSegments(sourceNodes).map((segment) => {
		for (const node of segment) {
			const start = resolveSelectorSourceIndex(selector, node.sourceIndex);
			if (node.type !== 'nesting' && !(node.type === 'tag' && node.value.startsWith('#{'))) {
				return extractSelectorSegment(resolvedNodes, start);
			}

			// A suffix on `&` or an interpolated selector extends the final compound of its expansion.
			const end = resolveSelectorSourceIndex(selector, node.sourceIndex + node.toString().trim().length);
			const expansion = selector.resolved.slice(start, end).trimEnd();
			if (expansion) return extractSelectorSegment(resolvedNodes, start + expansion.length - 1);
		}
		return [];
	});

	return segments.filter((segment, index) => segment.length > 0
		&& segments.findIndex((other) => other.length === segment.length && other[0] === segment[0]) === index);
};
