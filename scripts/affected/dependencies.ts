import ts from 'typescript';
import { projectPath, projectProgram } from '../project.ts';

// Resolve named imports to their declarations. Following every re-export in #rules
// would make every rule test depend on every rule, including type-only changes.
export function dependencies(root: string) {
	const { paths, program } = projectProgram(root);
	const checker = program.getTypeChecker();
	const consumers = new Map<string, Set<string>>();
	const connect = (symbol: ts.Symbol | undefined, path: string) => {
		for (const node of symbol?.declarations ?? []) {
			const source = projectPath(root, node.getSourceFile().fileName);
			let pathsForSource = consumers.get(source);
			if (!pathsForSource) {
				pathsForSource = new Set();
				consumers.set(source, pathsForSource);
			}
			pathsForSource.add(path);
		}
	};
	function registerImport(statement: ts.ImportDeclaration, path: string) {
		const module = checker.getSymbolAtLocation(statement.moduleSpecifier);
		connect(module, path);
		const bindings = statement.importClause?.namedBindings;
		if (!bindings || !module) return;
		if (ts.isNamespaceImport(bindings)) {
			for (const item of checker.getExportsOfModule(module)) {
				connect(item.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(item) : item, path);
			}
			return;
		}
		for (const element of bindings.elements) {
			const symbol = checker.getSymbolAtLocation(element.name);
			if (symbol) connect(checker.getAliasedSymbol(symbol), path);
		}
	}

	for (const file of program.getSourceFiles()) {
		const path = projectPath(root, file.fileName);
		for (const statement of file.statements) {
			if (ts.isImportDeclaration(statement)) registerImport(statement, path);
		}
	}

	function dependents(changed: Iterable<string>) {
		const seen = new Set(changed);
		const pending = [...seen];
		while (pending.length) {
			const current = pending.pop();
			if (!current) continue;
			for (const consumer of consumers.get(current) ?? []) {
				if (!seen.has(consumer)) pending.push(consumer);
				seen.add(consumer);
			}
		}
		return seen;
	}
	return { paths, dependents };
}
