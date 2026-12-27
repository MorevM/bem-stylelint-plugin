import { join } from 'node:path';
import { arrayUnique } from '@morev/utils';
import ts from 'typescript';
import { projectPath, projectProgram, testFile } from '../project.ts';

const compare = (a: string, b: string) => a.localeCompare(b, 'en');

function original(checker: ts.TypeChecker, symbol: ts.Symbol) {
	return symbol.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function location(root: string, node: ts.Node) {
	const file = node.getSourceFile();
	const { line } = file.getLineAndCharacterOfPosition(node.getStart());
	return `${projectPath(root, file.fileName)}:${line + 1}`;
}

// A re-export can change the name again before it reaches a consumer.
// Collect aliases before filtering files so even a chain of renames stays visible.
function referenceNames(program: ts.Program, target: ts.Symbol) {
	const checker = program.getTypeChecker();
	const names = new Set([target.name]);
	function add(name: ts.Identifier | ts.StringLiteral) {
		const symbol = checker.getSymbolAtLocation(name);
		if (symbol && original(checker, symbol) === target) names.add(name.text);
	}
	function collect(statement: ts.Statement) {
		if (ts.isExportDeclaration(statement)) {
			const clause = statement.exportClause;
			if (clause && ts.isNamedExports(clause)) {
				for (const item of clause.elements) add(item.name);
			}
			return;
		}
		if (!ts.isImportDeclaration(statement)) return;
		const clause = statement.importClause;
		if (clause?.name) add(clause.name);
		const bindings = clause?.namedBindings;
		if (bindings && ts.isNamedImports(bindings)) {
			for (const item of bindings.elements) {
				if (item.propertyName) add(item.name);
			}
		}
	}
	for (const file of program.getSourceFiles()) {
		for (const statement of file.statements) collect(statement);
	}
	return names;
}

function references(root: string, program: ts.Program, target: ts.Symbol, onlyTests: boolean) {
	const names = referenceNames(program, target);
	const candidates = [...names];
	const checker = program.getTypeChecker();
	const matches: string[] = [];
	const declarations: readonly ts.Node[] = target.declarations ?? [];
	function visit(node: ts.Node) {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
		if (ts.isIdentifier(node) && names.has(node.text) && !declarations.includes(node.parent)) {
			const symbol = ts.isShorthandPropertyAssignment(node.parent)
				? checker.getShorthandAssignmentValueSymbol(node.parent)
				: checker.getSymbolAtLocation(node);
			if (symbol && original(checker, symbol) === target) matches.push(location(root, node));
		}
		ts.forEachChild(node, visit);
	}
	for (const file of program.getSourceFiles()) {
		if (file.isDeclarationFile || (onlyTests && !testFile.test(file.fileName))) continue;
		if (file.text.includes('\\u') || candidates.some((name) => file.text.includes(name))) visit(file);
	}
	return arrayUnique(matches);
}

// Only follow types in the public signature. Traversing bodies would include private implementation details.
function relatedTypes(root: string, checker: ts.TypeChecker, declaration: ts.Declaration) {
	const types = new Set<ts.Declaration>();
	function visit(node: ts.Node) {
		if (ts.isBlock(node)) return;
		if (ts.isTypeReferenceNode(node)) {
			const symbol = checker.getSymbolAtLocation(node.typeName);
			const type = symbol && original(checker, symbol).declarations?.[0];
			if (type && type !== declaration && (ts.isTypeAliasDeclaration(type) || ts.isInterfaceDeclaration(type))
				&& projectPath(root, type.getSourceFile().fileName).startsWith('src/')) types.add(type);
		}
		ts.forEachChild(node, visit);
	}
	visit(declaration);
	return [...types].map((type) => `${location(root, type)}\n${type.getText()}`);
}

function catalog(root: string, program: ts.Program, paths: string[]) {
	const checker = program.getTypeChecker();
	return paths.flatMap((path) => {
		const group = /^src\/modules\/([^/]+)\/index\.ts$/u.exec(path)?.[1];
		if (!group) return [];
		const file = program.getSourceFile(join(root, path));
		const module = file && checker.getSymbolAtLocation(file);
		if (!module) return [];
		return checker.getExportsOfModule(module).sort((a, b) => compare(a.name, b.name)).flatMap((item) => {
			const symbol = original(checker, item);
			const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
			if (!declaration) return [];
			const description = ts.displayPartsToString(symbol.getDocumentationComment(checker));
			const docs = ts.getJSDocCommentsAndTags(declaration).map((comment) => comment.getText()).join('\n');
			return [{ group, name: item.name, symbol, declaration, description, docs }];
		});
	});
}

function formatSignature(
	name: string, declaration: ts.Declaration, local: ts.TypeChecker, options: ts.CompilerOptions,
) {
	if (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration)) return declaration.getText();

	// Explicit signatures need no library loading. For inference, follow only the implementation's imports.
	let checker = local;
	let node = declaration;
	const value = ts.isVariableDeclaration(declaration) ? declaration.initializer : declaration;
	const isAnnotated = Boolean((ts.isVariableDeclaration(declaration) && declaration.type)
		|| (value && ts.isFunctionLike(value) && value.type));
	if (!isAnnotated) {
		const path = declaration.getSourceFile().fileName;
		const resolved = ts.createProgram([path], { ...options, types: [] });
		const file = resolved.getSourceFile(path);
		checker = resolved.getTypeChecker();
		const module = file && checker.getSymbolAtLocation(file);
		// Match the original declaration even when the module exports it under a different name.
		const match = module && checker.getExportsOfModule(module)
			.map((item) => original(checker, item).valueDeclaration)
			.find((item) => item?.getSourceFile() === file && item?.pos === declaration.pos);
		if (!match) throw new Error(`Cannot resolve ${name}`);
		node = match;
	}
	const type = checker.getTypeAtLocation(node);
	const flags = type.getCallSignatures().length ? ts.TypeFormatFlags.NoTruncation : ts.TypeFormatFlags.None;
	return `${name}: ${checker.typeToString(type, node, flags)}`;
}

function summary(name: string, description: string) {
	const first = description.split(/(?<=\.)\s+|\n\s*\n/u)[0].replaceAll(/\s+/gu, ' ');
	return first ? `${name} — ${first}` : name;
}

const help = [
	'pnpm modules list [module]     List shared exports by module (default).',
	'pnpm modules search <words>    Match any word in module names, export names or JSDoc.',
	'pnpm modules show <name>       Show the signature, JSDoc, related types and tests.',
	'pnpm modules usages <name>     Find direct references with file names and line numbers.',
	'',
	'Search ranks results by the number of distinct matching words, then by matches in the export name.',
	'Use <module>/<name> to disambiguate exports with the same name.',
	'',
	'Examples',
	'  pnpm modules list selectors',
	'  pnpm modules search interpolation placeholder',
	'  pnpm modules show resolveNestedSelector',
	'  pnpm modules usages getRuleContentMeta',
].join('\n');

export function modules(root: string, args: string[]) {
	const [command = 'list', ...values] = args;
	if (command === '--help' || command === '-h') return help;
	if (!['list', 'search', 'show', 'usages'].includes(command)) throw new Error(help);
	if (command === 'list' && values.length > 1) throw new Error(help);
	if (command === 'search' && !values.length) throw new Error(help);
	if ((command === 'show' || command === 'usages') && values.length !== 1) throw new Error(help);

	const isBrowsing = command === 'list' || command === 'search';
	const { program, paths, options } = projectProgram(root, isBrowsing ? 'modules' : 'project');
	const entries = catalog(root, program, paths);
	const [query] = values;
	if (command === 'search') {
		const words = arrayUnique(values.join(' ').toLowerCase().split(/\s+/u).filter(Boolean));
		const results = entries.map(({ group, name, description, docs }) => {
			const identifier = name.toLowerCase();
			const text = [group, identifier, description, docs].join(' ').toLowerCase();
			const hits = words.filter((word) => text.includes(word)).length;
			const nameHits = words.filter((word) => identifier.includes(word)).length;
			return { group, name, description, hits, nameHits };
		}).filter(({ hits }) => hits > 0)
			.sort((a, b) => b.hits - a.hits || b.nameHits - a.nameHits);
		return results.map(({ group, name, description }) =>
			summary(`${group}/${name}`, description)).join('\n') || 'No matches.';
	}
	if (command === 'list') {
		const groups = new Map<string, string[]>();
		for (const { group, name, description } of entries) {
			if (query && query !== group) continue;
			const lines = groups.get(group) ?? [];
			lines.push(summary(`  ${name}`, description));
			groups.set(group, lines);
		}
		if (!groups.size) throw new Error(`Unknown module: ${query}`);
		return [...groups].map(([group, lines]) => [`#modules/${group}`, ...lines].join('\n')).join('\n\n');
	}

	const matches = entries.filter(({ group, name }) => name === query || `${group}/${name}` === query);
	if (!matches.length) throw new Error(`Unknown export: ${query}`);
	if (matches.length > 1) {
		const choices = matches.map(({ group, name }) => `${group}/${name}`);
		throw new Error(`Choose one of: ${choices.join(', ')}`);
	}
	const { group, name, symbol, docs, declaration } = matches[0];
	const uses = references(root, program, symbol, command === 'show');
	if (command === 'usages') return uses.join('\n') || 'No usages.';
	const tests = arrayUnique(uses.map((use) => use.split(':')[0]));
	const checker = program.getTypeChecker();
	const signature = formatSignature(name, declaration, checker, options);
	return [
		`#modules/${group} · ${location(root, declaration)}`,
		`Tests: ${tests.join(', ') || 'No direct references'}`,
		[docs, signature].filter(Boolean).join('\n'),
		...relatedTypes(root, checker, declaration),
	].join('\n\n');
}
