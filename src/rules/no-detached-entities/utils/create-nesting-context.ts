import { arrayUnique, isEmpty, isString, isUndefined, toArray } from '@morev/utils';
import type { ChildNode, Node } from 'postcss';
import type { BemEntity } from '#modules/bem';
import type { EntityKind, Nesting, NestingOwner, Owner } from '../no-detached-entities.types.ts';
import type { DeclarationContext } from './create-declaration-contexts.ts';

/**
 * Canonical entity or implicit ancestor in one context's structural hierarchy.
 */
type EntityNode = {
	/**
	 * Most specific BEM category represented by this node.
	 */
	kind: EntityKind;

	/**
	 * Canonical class selector, including all entity parts.
	 */
	selector: string;

	/**
	 * Immediate semantic ancestor, independently of authored nesting.
	 */
	parent: EntityNode | undefined;

	/**
	 * Immediate semantic descendants, including undeclared intermediate entities.
	 */
	children: Set<EntityNode>;

	/**
	 * Whether a local selector explicitly declares this entity, including under inherited context.
	 */
	isStructural: boolean;
};

/**
 * A static condition awaiting the other declarations that can affect its ownership.
 */
type FixCandidate = {
	/**
	 * Entity that will own the local condition.
	 */
	target: EntityNode;

	/**
	 * Canonical selector of the authored enclosing rule.
	 */
	enclosing: string;

	/**
	 * Possible paths from the first child of the enclosing rule to the condition owner.
	 */
	alternatives: EntityNode[][];

	/**
	 * Shortest path compatible with the projected declarations.
	 */
	path?: EntityNode[];
};

/**
 * Collects declaration evidence and resolves configured owners without reparsing selectors.
 * Registration finishes before ownership queries so later declarations participate equally.
 *
 * @param   nesting          Structural policies with defaults applied.
 * @param   isIgnored        Whether a canonical entity is exempt from ownership requirements.
 * @param   context          Local declarations and compatible outer declaration lookup.
 * @param   isUtilityClass   Excludes implicit parents that cannot supply a BEM owner.
 *
 * @returns                  Declaration registration, owner lookup, and missing-owner diagnostics.
 */
export const createNestingContext = (
	nesting: Nesting,
	isIgnored: (selector: string) => boolean,
	context: DeclarationContext,
	isUtilityClass?: (name: string) => boolean,
) => {
	const entities = new Map<string, EntityNode>();
	const branchCounts = new Map<EntityNode, number>();
	const ownerCache = new Map<string, string[]>();
	const chainCache = new Map<string, EntityNode[]>();

	const register = (entity: BemEntity, sourceNode: Node, line: number | undefined, isStructural: boolean) => {
		const parts: Array<[EntityKind, string]> = [['block', entity.block.selector]];
		if (entity.element) parts.push(['element', entity.element.selector]);
		if (entity.modifierName) {
			parts.push([entity.element ? 'elementModifier' : 'blockModifier', entity.modifierName.selector]);
		}
		if (entity.modifierValue) {
			parts.push([entity.element ? 'elementModifierValue' : 'blockModifierValue', entity.modifierValue.selector]);
		}

		let selector = '';
		let parent: EntityNode | undefined;
		for (const [kind, part] of parts) {
			selector += part;
			let node = entities.get(selector);
			if (!node) {
				node = { kind, selector, parent, children: new Set(), isStructural: false };
				entities.set(selector, node);
				parent?.children.add(node);
			}
			parent = node;
		}
		parent!.isStructural ||= isStructural;
		if (!isUndefined(line)) {
			const declarations = context.declarations.get(selector) ?? [];
			declarations.push({ node: sourceNode, line });
			context.declarations.set(selector, declarations);
		}
	};

	const getParent = (entity: EntityNode, kind: NestingOwner): EntityNode => {
		let { parent } = entity;
		while (parent) {
			if (parent.kind === kind) return parent;
			parent = parent.parent;
		}
		// Incomplete modifier values can lack a modifier name; their base is still usable.
		return entity.parent!;
	};

	const getBranchWeight = (entity: EntityNode, children: number, assumed: ReadonlySet<EntityNode>): number => {
		if (entity.isStructural || assumed.has(entity)) return 1;
		if (children === 0) return 0;
		// Elements are distinct block branches; explicit modifier groups absorb their values.
		if (entity.kind === 'element' || context.declarations.has(entity.selector)) return 1;
		return children;
	};
	const emptyAssumptions = new Set<EntityNode>();
	const getBranchCount = (entity: EntityNode): number => {
		if (branchCounts.has(entity)) return branchCounts.get(entity)!;
		let count = 0;
		for (const child of entity.children) {
			count += getBranchWeight(child, getBranchCount(child), emptyAssumptions);
		}
		branchCounts.set(entity, count);
		return count;
	};

	/**
	 * Projects the ancestors affected by a diagnostic or a batch of fixes.
	 * This prevents a new modifier group from also requiring a redundant element wrapper.
	 *
	 * @param   declarations   Entities expected to have a structural declaration after the edit.
	 *
	 * @returns                Projected declarations and structural branch counts.
	 */
	const projectBranches = (declarations: Iterable<EntityNode>) => {
		const counts = new Map<EntityNode, number>();
		const assumed = new Set<EntityNode>();
		const getCount = (entity: EntityNode) => counts.get(entity) ?? getBranchCount(entity);
		for (const entity of declarations) {
			let difference = 1 - getBranchWeight(entity, getCount(entity), assumed);
			assumed.add(entity);
			let { parent } = entity;
			while (parent && difference !== 0) {
				const previous = getCount(parent);
				const next = previous + difference;
				difference = getBranchWeight(parent, next, assumed) - getBranchWeight(parent, previous, assumed);
				counts.set(parent, next);
				parent = parent.parent;
			}
		}
		return { assumed, getCount };
	};

	const resolveOwners = (entity: EntityNode, projected?: ReturnType<typeof projectBranches>): string[] => {
		if (entity.kind === 'block') return [];
		const policy = nesting[entity.kind];

		const fallback: string[] = [];
		for (const entry of policy) {
			const parent = getParent(entity, isString(entry) ? entry : entry.parent);
			if (isUtilityClass?.(parent.selector.slice(1))) continue;
			if (isString(entry)) {
				fallback.push(parent.selector);
				continue;
			}
			const conditions = toArray(entry.when);
			if (conditions.includes('exists') && (context.hasDeclaration(parent.selector) || projected?.assumed.has(parent))) {
				return [parent.selector];
			}
			if (conditions.includes('shared') && (projected?.getCount(parent) ?? getBranchCount(parent)) > 1) {
				return [parent.selector];
			}
		}
		return arrayUnique(fallback);
	};

	const getOwners = (selector: string) => {
		if (!ownerCache.has(selector)) ownerCache.set(selector, resolveOwners(entities.get(selector)!));
		return ownerCache.get(selector)!;
	};

	/**
	 * Enumerates possible ancestor paths; BEM depth bounds the search independently of file size.
	 * Conditions are checked against each complete path after its new declarations are projected.
	 *
	 * @param   entity      Entity whose potential owners are being considered.
	 * @param   enclosing   Autofix needs all steps back to the authored scope, including existing parents.
	 *
	 * @returns             Paths ordered from outermost owner to immediate owner.
	 */
	const getPaths = (entity: EntityNode, enclosing?: string): EntityNode[][] => {
		const paths: EntityNode[][] = [[]];
		if (entity.kind === 'block' || isIgnored(entity.selector)) return paths;
		const policy = nesting[entity.kind];

		const parents = new Set<EntityNode>();
		for (const entry of policy) {
			const kind = isString(entry) ? entry : entry.parent;
			const parent = getParent(entity, kind);
			if (!isUtilityClass?.(parent.selector.slice(1))) parents.add(parent);
		}
		for (const parent of parents) {
			if (enclosing && (parent.selector === enclosing || !parent.selector.startsWith(enclosing))) continue;
			if (!enclosing && context.hasDeclaration(parent.selector)) paths.push([parent]);
			else paths.push(...getPaths(parent, enclosing).map((path) => [...path, parent]));
		}
		return paths;
	};

	const getOwnerPath = (selector: string, hasLocalExtension: boolean): EntityNode[] => {
		const cacheKey = `${selector}:${hasLocalExtension ? 'extension' : 'entity'}`;
		if (chainCache.has(cacheKey)) return chainCache.get(cacheKey)!;
		const entity = entities.get(selector)!;
		const candidates = hasLocalExtension
			? getPaths(entity).map((path) => [...path, entity])
			: getPaths(entity);
		let best: EntityNode[] = [];
		let missing = Infinity;
		for (const path of candidates) {
			const declarations = path.filter((owner) => !context.hasDeclaration(owner.selector));
			if (declarations.length >= missing) continue;
			const projected = projectBranches(declarations);
			const isValid = path.every((owner, index) => {
				if (context.hasDeclaration(owner.selector) || isIgnored(owner.selector)) return true;
				const expected = resolveOwners(owner, projected);
				const parent = path[index - 1];
				return isEmpty(expected) || (!isUndefined(parent) && expected.includes(parent.selector));
			});
			if (!isValid) continue;
			const expected = hasLocalExtension ? [selector] : resolveOwners(entity, projected);
			const parent = path.at(-1);
			if (!isEmpty(expected) && (isUndefined(parent) || !expected.includes(parent.selector))) continue;
			best = path;
			missing = declarations.length;
		}

		const result = best.length > 1 ? best : [];
		chainCache.set(cacheKey, result);
		return result;
	};

	const getOwnerChain = (selector: string, hasLocalExtension: boolean, from: Node): readonly Owner[] => {
		// The required path is shared within a context; its most useful declaration lines depend on the caller.
		return getOwnerPath(selector, hasLocalExtension).map((owner) => ({
			selector: owner.selector,
			line: context.getDeclarationLine(owner.selector, from),
		}));
	};

	const candidates = new Map<ChildNode, FixCandidate[]>();
	const registerFix = (node: ChildNode, selector: string, enclosing: string) => {
		const target = entities.get(selector)!;
		const alternatives = getPaths(target, enclosing)
			.map((path) => [...path, target])
			.sort((a, b) => a.length - b.length);
		const candidate: FixCandidate = { target, enclosing, alternatives };
		if (!candidates.has(node)) candidates.set(node, []);
		candidates.get(node)!.push(candidate);
		return candidate;
	};

	const isValidPath = (path: EntityNode[], enclosing: string, projected: ReturnType<typeof projectBranches>) => {
		return path.every((owner, index) => {
			if (isIgnored(owner.selector)) return true;
			const expected = resolveOwners(owner, projected);
			return isEmpty(expected) || expected.includes(path[index - 1]?.selector ?? enclosing);
		});
	};

	const getConsecutiveGroup = (source: ChildNode, parents: EntityNode[], reserved: ReadonlySet<string>) => {
		const group: FixCandidate[] = [];
		let current: ChildNode | undefined = source;
		while (current) {
			const branches = candidates.get(current);
			if (branches?.length !== 1) break;
			const [candidate] = branches;
			if (candidate.path?.length !== parents.length + 1 || reserved.has(candidate.target.selector)) break;
			if (!parents.every((owner, index) => candidate.path?.[index] === owner)) break;
			group.push(candidate);
			current = current.next();
		}
		return group;
	};

	const resolveFixes = (reserved: ReadonlySet<string>) => {
		if (isEmpty(candidates)) return;
		// Two distinct values can require a modifier group even when neither diagnostic needs one.
		const planned = new Set<EntityNode>();
		const all = [...candidates.values()].flat();
		for (const { target } of all) planned.add(target);
		let previousSize: number;
		do {
			previousSize = planned.size;
			const projected = projectBranches(planned);
			for (const candidate of all) {
				candidate.path = candidate.alternatives.find((path) => isValidPath(path, candidate.enclosing, projected));
				for (const owner of candidate.path ?? []) planned.add(owner);
			}
			// A new group can activate "exists" or absorb values counted by "shared".
		} while (planned.size !== previousSize);

		// With "shared" alone and a different fallback, a partial group can be invalid.
		// Count only consecutive conditions that can enter the same parent together.
		const checked = new Set<FixCandidate>();
		for (const [source, branches] of candidates) {
			if (branches.length !== 1) continue;
			const [candidate] = branches;
			const { path, enclosing } = candidate;
			if (!path || checked.has(candidate) || isValidPath(path, enclosing, projectBranches(path))) continue;
			const parents = path.slice(0, -1);
			const group = getConsecutiveGroup(source, parents, reserved);
			if (isEmpty(group)) {
				candidate.path = undefined;
				continue;
			}

			const together = projectBranches([...parents, ...group.map(({ target }) => target)]);
			const canGroup = group.every((entry) => isValidPath(entry.path!, enclosing, together));
			for (const entry of group) {
				checked.add(entry);
				if (!canGroup) entry.path = undefined;
			}
		}
	};

	return {
		register,
		getOwners,
		getOwnerChain,
		getDeclarationLine: context.getDeclarationLine,
		registerFix,
		resolveFixes,
	};
};
