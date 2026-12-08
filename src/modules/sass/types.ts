/**
 * Statically known Sass variable bindings.
 */
export type SassVariableBindings = Record<string, string | null>;

/**
 * A statically resolved Sass value with its literal provenance.
 */
export type ResolvedSassValue = {
	/**
	 * Resolved string value.
	 */
	value: string;

	/**
	 * Kind of reference that forms the complete value.
	 */
	reference: 'self' | 'variable' | null;

	/**
	 * Literal spans in the resolved value, paired with their start in the authored expression.
	 */
	literalRanges: Array<[start: number, end: number, sourceIndex: number]>;
};
