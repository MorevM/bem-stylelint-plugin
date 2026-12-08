import { isDeclaration } from '#modules/postcss/is-declaration/is-declaration';
import { isRoot } from '#modules/postcss/is-root/is-root';
import {
	isSimpleSassVariableName,
	normalizeSassMemberName,
	resolveSassValueWithMeta,
} from '#modules/sass';
import type { ChildNode, Container, Declaration, Root } from 'postcss';
import type { ResolvedSassValue, SassVariableBindings } from '#modules/sass';

type Options = {
	/**
	 * Selector represented by `&` in this container.
	 */
	context?: string;

	/**
	 * Variables inherited from outer containers.
	 */
	inheritedVariables?: SassVariableBindings;

	/**
	 * Stops before this direct child to preserve source-order visibility in nested branches.
	 */
	stopBefore?: ChildNode;
};

/**
 * A statically resolved direct SASS variable declaration.
 */
type ResolvedSassDeclaration = {
	/**
	 * Original PostCSS declaration.
	 */
	declaration: Declaration;

	/**
	 * Resolved value and ranges authored literally in this declaration.
	 */
	resolved: ResolvedSassValue | null;
};

/**
 * Resolves the text as written so literal ranges include any intervening comments.
 *
 * @param   declaration   Sass variable declaration.
 * @param   variables     Bindings visible at this point, including the owner selector if known.
 *
 * @returns               Declaration and its resolved value.
 */
const resolveDeclaration = (declaration: Declaration, variables: SassVariableBindings): ResolvedSassDeclaration => {
	const raw = declaration.raws.value;
	const source = raw?.value === declaration.value ? raw.raw : declaration.value;
	return { declaration, resolved: resolveSassValueWithMeta(source, variables) };
};

/**
 * Exposes a declaration under its written name and its Sass-equivalent name.
 *
 * @param   variables   Bindings to update.
 * @param   entry       Resolved declaration.
 */
const setBinding = (variables: SassVariableBindings, entry: ResolvedSassDeclaration) => {
	const name = entry.declaration.prop;
	const value = entry.resolved?.value ?? null;
	variables[name] = value;
	variables[normalizeSassMemberName(name)] = value;
};

/**
 * Indexes direct root variables and looks them up in source order during one rule inspection.
 *
 * @param   root   Stylesheet being inspected.
 *
 * @returns        Lookup of the declarations and bindings visible before a root child.
 */
const indexRootDeclarations = (root: Root) => {
	const declarations: Declaration[] = [];
	const countBefore = new Map<ChildNode, number>();
	for (const child of root.nodes) {
		countBefore.set(child, declarations.length);
		if (isDeclaration(child) && isSimpleSassVariableName(child.prop)) declarations.push(child);
	}
	const resolved: ResolvedSassDeclaration[] = [];
	let prefix = { declarations: [] as ResolvedSassDeclaration[], variables: {} as SassVariableBindings };
	return (stopBefore?: ChildNode) => {
		const count = stopBefore ? countBefore.get(stopBefore) ?? declarations.length : declarations.length;
		if (count === prefix.declarations.length) return prefix;

		// Copy the previous prefix so that a later assignment cannot change an earlier result.
		const previous = count > prefix.declarations.length ? prefix : undefined;
		const entries = previous?.declarations.slice() ?? [];
		const variables = { ...previous?.variables };
		for (let index = entries.length; index < count; index++) {
			// A complete lookup may have resolved these declarations before a partial lookup.
			if (index === resolved.length) resolved.push(resolveDeclaration(declarations[index], variables));
			const entry = resolved[index];
			entries.push(entry);
			setBinding(variables, entry);
		}
		prefix = { declarations: entries, variables };
		return prefix;
	};
};

/**
 * Root data shared during one synchronous rule inspection.
 */
type RootScope = {
	/**
	 * Source-order lookup shared by children of this root.
	 */
	lookup?: ReturnType<typeof indexRootDeclarations>;

	/**
	 * Complete bindings used by selector interpolation.
	 */
	variables?: SassVariableBindings;
};

const rootScopes = new WeakMap<Root, RootScope>();

/**
 * Shares root declarations until the rule returns. A fix can edit or reorder any declaration.
 *
 * @param   root   Stylesheet passed to the rule.
 * @param   mode   Read operations share bindings. Edits suspend reuse and invalidate the enclosing scope.
 * @param   run    Synchronous operation on the stylesheet.
 */
const withRootSassScope = (root: Root, mode: 'read' | 'edit', run: () => void) => {
	const wasActive = rootScopes.has(root);
	if (mode === 'read') rootScopes.set(root, {});
	else rootScopes.delete(root);
	try {
		run();
	} finally {
		// A nested inspection may have edited the same root.
		if (wasActive) rootScopes.set(root, {});
		else rootScopes.delete(root);
	}
};

/**
 * Resolves direct SASS declarations sequentially within a PostCSS container.
 *
 * @param   node      Container whose direct declarations should be resolved.
 * @param   options   Resolution context and inherited variables.
 *
 * @returns           Resolved declarations and direct bindings created by the container.
 */
const resolveSassDeclarations = (
	node: Container,
	options: Options = {},
) => {
	if (isRoot(node) && options.context === undefined && !options.inheritedVariables) {
		const scope = rootScopes.get(node);
		if (scope) {
			scope.lookup ??= indexRootDeclarations(node);
			return scope.lookup(options.stopBefore);
		}
	}

	const variables: SassVariableBindings = { ...options.inheritedVariables, '&': options.context ?? null };
	const directVariables: SassVariableBindings = {};
	const declarations: ResolvedSassDeclaration[] = [];
	for (const child of node.nodes ?? []) {
		if (child === options.stopBefore) break;
		if (!isDeclaration(child) || !isSimpleSassVariableName(child.prop)) continue;
		const entry = resolveDeclaration(child, variables);
		setBinding(variables, entry);
		setBinding(directVariables, entry);
		declarations.push(entry);
	}

	return { declarations, variables: directVariables };
};

/**
 * Reads complete stylesheet bindings for a selector path. Standalone calls see the current AST.
 *
 * @param   root   Stylesheet containing the selector, or `null` for a detached node.
 *
 * @returns        Variables available to top-level selectors.
 */
const getRootSassVariables = (root: Root | null): SassVariableBindings => {
	if (!root) return {};
	const scope = rootScopes.get(root);
	if (!scope) return resolveSassDeclarations(root).variables;
	scope.variables ??= resolveSassDeclarations(root).variables;
	return scope.variables;
};

export { getRootSassVariables, resolveSassDeclarations, withRootSassScope };
export type { ResolvedSassDeclaration };
