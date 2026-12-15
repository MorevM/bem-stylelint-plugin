import { getRoot, isAtRule, isRoot, isRule, resolveSassDeclarations } from '#modules/postcss';
import { resolveNestedSelector } from '../resolve-nested-selector/resolve-nested-selector.ts';
import type { AtRule, Document, Node, Root, Rule } from 'postcss';
import type { SassVariableBindings } from '#modules/sass';

/**
 * Controls whether the caller needs a unique selector for the containing rule.
 */
type Options = {
	/**
	 * Keep context-independent values when a selector list makes the value of `&` ambiguous.
	 */
	allowAmbiguousOwner?: boolean;
};

/**
 * Resolves direct Sass declarations using only bindings visible before each nested scope.
 * Grouping at-rules introduce a variable scope but do not change the selector used for `&`.
 *
 * @param   node      Container whose direct declarations should be resolved.
 * @param   options   Whether values independent of an ambiguous owner are useful.
 *
 * @returns           Declarations and their style-rule owner, or `null` for detached or ambiguous selectors.
 */
export const resolveVariableDeclarations = (node: Root | Rule | AtRule, options: Options = {}) => {
	const root = getRoot(node);
	if (!root) return null;
	if (isRoot(node)) return { declarations: resolveSassDeclarations(root).declarations, owner: null };

	const scopes: Array<Rule | AtRule> = [];
	let current: Document | Node | undefined = node;
	while (isRule(current) || isAtRule(current)) {
		scopes.unshift(current);
		current = current.parent;
	}

	let inheritedVariables: SassVariableBindings = resolveSassDeclarations(root, { stopBefore: scopes[0] }).variables;
	let context: string | undefined;
	const path: string[] = [];

	for (const [index, scope] of scopes.entries()) {
		if (isRule(scope) || (isAtRule(scope, ['at-root', 'nest']) && scope.params && !scope.params.startsWith('('))) {
			const selectors = resolveNestedSelector({ node: scope });
			if (selectors.length !== 1 && !options.allowAmbiguousOwner) return null;
			context = selectors.length === 1 ? selectors[0].resolved : undefined;
			if (isRule(scope)) path.push(scope.selector);
		}

		const next = scopes[index + 1];
		const { variables, declarations } = resolveSassDeclarations(scope, {
			context, inheritedVariables, stopBefore: next,
		});
		if (!next) return { declarations, owner: context ? { selector: context, depth: path.length, path } : null };
		inheritedVariables = { ...inheritedVariables, ...variables };
	}
	return null;
};
