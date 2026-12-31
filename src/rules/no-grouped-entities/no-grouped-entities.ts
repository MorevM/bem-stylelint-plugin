import { fileExtension, isEmpty } from '@morev/utils';
import selectorParser from 'postcss-selector-parser';
import { resolveBemSelectorTarget } from '#modules/bem';
import { getRuleContentMeta, isAtRule, isNodeWithin, isRule, isSelectorOwnerNode } from '#modules/postcss';
import { createBemOptions, createDisabledRangeChecker, createRule, isSassSyntax, mergeMessages } from '#modules/rule-utils';
import { getResolvedNodesSourceRange, parseSelectors, resolveSelectorNodes, selectorNodesToString } from '#modules/selectors';
import { schema } from './no-grouped-entities.schema.ts';
import { getGroupedEntityFix } from './utils/get-grouped-entity-fix/get-grouped-entity-fix.ts';
import { isAllowedGroup } from './utils/is-allowed-group/is-allowed-group.ts';
import { normalizeAllowedBranch } from './utils/normalize-allowed-branch/normalize-allowed-branch.ts';
import type { AtRule, Node, Rule } from 'postcss';
import type { BemOptions } from '#modules/bem/types';
import type { MappedSelector } from '#modules/selectors/resolve-selector-nodes/resolve-selector-nodes.types';
import type { AllowedGroups } from './no-grouped-entities.schema.ts';

const parser = selectorParser();

type SourceRange = {
	/**
	 * End index in the selector source.
	 */
	endIndex: number;

	/**
	 * Start index in the selector source.
	 */
	index: number;
};

/**
 * Declaration owners and their locations within one selector list.
 */
type SelectorListAnalysis = {
	/**
	 * First authored range of every distinct BEM target in source order.
	 */
	targets: Map<string, SourceRange>;

	/**
	 * First authored branch for each fully resolved selector, including its BEM target.
	 */
	selectors: Map<string, SourceRange & {
		/**
		 * Several states of one entity can share a single diagnostic.
		 */
		entity: string;
	}>;

	/**
	 * Unique resolved selectors for the first grouped branch of each BEM target in strict mode.
	 */
	groupedSelectorsByTarget?: Map<string, string>;

	/**
	 * Local variant base of the first grouped branch for each BEM target.
	 */
	variantBasesByTarget?: Map<string, string>;

	/**
	 * Whether distinct BEM targets in this list are all local variants of one block or element.
	 */
	isLocalVariantGroup: boolean;

	/**
	 * Whether the complete selector list matches a configured exception.
	 */
	isAllowed: boolean;

	/**
	 * Selector-owning PostCSS node.
	 */
	node: Rule | AtRule;
};

/**
 * Resolves one unambiguous BEM target from an authored selector-list branch.
 * The most specific entity from the rightmost compound identifies what the branch styles.
 *
 * @param   branch              Authored selector branch and its resolved nodes.
 * @param   selector            Fully resolved selector text.
 * @param   bemOptions          BEM parsing settings.
 * @param   shouldMatchGroups   Whether local branch keys are needed for configured exceptions.
 *
 * @returns                     BEM identity, local variant owner and resolved selector, or `null`.
 */
const resolveBranchTarget = (
	branch: Pick<MappedSelector, 'resolved' | 'source'>,
	selector: string,
	bemOptions: BemOptions,
	shouldMatchGroups: boolean,
) => {
	const { resolved, source } = branch;
	const target = resolveBemSelectorTarget(resolved, bemOptions);
	if (target.status !== 'resolved') return null;

	const range = getResolvedNodesSourceRange([target.entityNode]);
	if (!range) return null;

	const { compound, entity, entityNode } = target;
	const hasState = compound.some((part) => part.type === 'pseudo' || part.type === 'attribute'
		|| (part.type === 'class' && bemOptions.isUtilityClass?.(part.value)));
	const isLocalVariant = (entity.modifierName || hasState) && !source.some((part) => part.type === 'combinator');
	const base = `${entity.block.selector}${entity.element?.selector ?? ''}`;
	const variantBase = isLocalVariant ? base : null;
	const selectorKey = /\s/u.test(selector) ? parser.processSync(selector, { lossless: false }) : selector;
	let localBranch: string | undefined;
	let blockBranch: string | undefined;
	if (shouldMatchGroups && compound.length === resolved.length) {
		const normalizeRelativeBranch = (baseLength: number) => normalizeAllowedBranch(compound.map((part) => {
			return part === entityNode ? `&${entity.bemSelector.slice(baseLength)}` : part.toString();
		}).join('').trim());
		localBranch = normalizeRelativeBranch(base.length);
		blockBranch = entity.element ? normalizeRelativeBranch(entity.block.selector.length) : localBranch;
	}

	return {
		block: entity.block.value,
		entity: entity.bemSelector,
		range,
		selector: selectorKey,
		variantBase,
		base,
		localBranch,
		blockBranch,
	};
};

/**
 * Blocks that own each expanded selector at a given nesting level.
 * A hoisted selector can occur under several lexical owners.
 */
type BlockScopes = Map<Node, Map<string, Set<string>>>;

/**
 * Finds the enclosing branch through conditional at-rules and bare `@at-root` wrappers.
 *
 * @param   scopes     Block scopes collected from the enclosing rules.
 * @param   node       Rule containing the nested selector.
 * @param   selector   Resolved lexical parent of this expansion.
 *
 * @returns            Blocks established by that branch, when known.
 */
const getEnclosingBlocks = (scopes: BlockScopes, node: Rule | AtRule, selector: string) => {
	let parent: Node | undefined = node.parent;
	while (parent) {
		const blocks = scopes.get(parent)?.get(selector);
		if (blocks) return blocks;
		parent = parent.parent;
	}
	return undefined;
};

/**
 * Resolves unambiguous BEM targets from the authored branches of one selector list.
 * Parent selector-list expansions are collapsed back into their authored branches.
 *
 * @param   node          Selector-owning PostCSS node.
 * @param   bemOptions    BEM parsing settings.
 * @param   scopes        Lexical block scopes shared with nested rules.
 * @param   allowGroups   Configured exceptions for local groups.
 * @param   isStrict      Whether to collect selectors for strict diagnostics.
 *
 * @returns               Selector-list analysis, or `null` when no target can be resolved.
 */
const analyzeSelectorList = (
	node: Rule | AtRule,
	bemOptions: BemOptions,
	scopes: BlockScopes,
	allowGroups: AllowedGroups,
	isStrict: boolean,
): SelectorListAnalysis | null => {
	const branches = new Map<number, {
		/**
		 * Range of the complete authored selector-list branch.
		 */
		range: SourceRange;

		/**
		 * All target resolutions produced by expanding this branch under its parents.
		 */
		paths: Array<ReturnType<typeof resolveBranchTarget>>;
	}>();

	const blockScopes = new Map<string, Set<string>>();
	const groupSource = allowGroups.length > 0 ? getRuleContentMeta(node).source : '';
	let group = groupSource.includes(',')
		? {
			bases: new Set<string>(),
			localBranches: new Set<string>(),
			blockBranches: new Set<string>(),
			elementBranches: new Set<string>(),
		}
		: undefined;
	let groupBlock: string | undefined;
	let hasAllBlockBranches = true;
	scopes.set(node, blockScopes);
	for (const branch of resolveSelectorNodes({ node }, ['source', 'lexicalParent'])) {
		const selector = selectorNodesToString(branch.resolved);
		const path = resolveBranchTarget(branch, selector, bemOptions, Boolean(group));
		const enclosingBlocks = branch.lexicalParent
			&& getEnclosingBlocks(scopes, node, selectorNodesToString(branch.lexicalParent));

		// Keep the original block in scope even when a nested rule styles a foreign target.
		const blocks = blockScopes.get(selector) ?? new Set<string>();
		if (enclosingBlocks?.size) {
			enclosingBlocks.forEach((block) => blocks.add(block));
		} else if (path) {
			blocks.add(path.block);
		}
		blockScopes.set(selector, blocks);

		const range = getResolvedNodesSourceRange(branch.resolved);
		if (!range) {
			group = undefined;
			continue;
		}

		const authored = branches.get(range.index) ?? { range, paths: [] };
		// An authored branch must declare the same local target under every parent expansion.
		const isOwned = !enclosingBlocks || [...enclosingBlocks].every((block) => block === path?.block);
		authored.paths.push(isOwned ? path : null);
		branches.set(range.index, authored);

		if (!group) continue;
		if (!isOwned || !path?.localBranch || (groupBlock && groupBlock !== path.block)) {
			group = undefined;
			continue;
		}

		groupBlock = path.block;
		group.bases.add(path.base);
		group.localBranches.add(path.localBranch);
		if (path.blockBranch) {
			group.blockBranches.add(path.blockBranch);
			if (path.blockBranch !== path.localBranch) group.elementBranches.add(path.blockBranch);
		} else {
			hasAllBlockBranches = false;
		}
	}

	const targets = new Map<string, SourceRange>();
	const selectors: SelectorListAnalysis['selectors'] = new Map();
	const variantBases = new Set<string | null>();

	const orderedBranches = [...branches.values()].toSorted((a, b) => a.range.index - b.range.index);
	const variantBasesByTarget = orderedBranches.length > 1 ? new Map<string, string>() : undefined;
	const groupedSelectorsByTarget = isStrict && orderedBranches.length > 1 ? new Map<string, string>() : undefined;
	for (const { range, paths } of orderedBranches) {
		if (!paths.every((path) => path !== null)) continue;

		const [first] = paths;
		if (!paths.every((path) => path.entity === first.entity)) continue;
		if (!targets.has(first.entity)) {
			targets.set(first.entity, first.range);
			if (first.variantBase) variantBasesByTarget?.set(first.entity, first.variantBase);
			if (groupedSelectorsByTarget && paths.every((path) => path.selector === first.selector)) {
				groupedSelectorsByTarget.set(first.entity, first.selector);
			}
		}

		for (const path of paths) {
			if (!selectors.has(path.selector)) selectors.set(path.selector, { ...range, entity: path.entity });
			variantBases.add(path.variantBase);
		}
	}
	if (targets.size === 0) return null;

	const isLocalVariantGroup = targets.size > 1 && variantBases.size === 1 && !variantBases.has(null);
	const isAllowed = Boolean(group && targets.size > 1
		&& branches.size === parseSelectors(groupSource).length
		&& (
			(group.bases.size === 1 && isAllowedGroup(allowGroups, group.localBranches))
			|| (hasAllBlockBranches && group.elementBranches.size > 0
				&& isAllowedGroup(allowGroups, group.blockBranches, group.elementBranches))
		));
	return { node, targets, selectors, variantBasesByTarget, groupedSelectorsByTarget, isLocalVariantGroup, isAllowed };
};

/**
 * Siblings must match the complete authored selector, including any state.
 * When a diagnostic covers a BEM entity, all its branches must move together.
 *
 * @param   analysis   Group with the source range of each resolved selector.
 * @param   repeated   Declarations to consolidate in default mode. Strict mode considers every branch.
 *
 * @returns            Resolved selectors keyed by their original spelling.
 */
const getFixSelectors = (analysis: SelectorListAnalysis, repeated?: Map<string, SelectorListAnalysis>) => {
	const { raw } = getRuleContentMeta(analysis.node);
	const selectors = new Map<string, string>();
	for (const [selector, { index, endIndex, entity }] of analysis.selectors) {
		if (repeated && !repeated.has(analysis.isLocalVariantGroup ? selector : entity)) continue;
		selectors.set(raw.slice(index, endIndex), selector);
	}
	return selectors;
};

export default createRule({
	name: 'no-grouped-entities',
	meta: {
		category: 'Entity structure',
		categoryOrder: 3,
		isScssOnly: false,
		description: 'Prevents BEM entities from having both grouped and separate declarations.',
		deprecated: false,
		fixable: true,
	},
	messages: {
		grouped: (target: string, owner: string) =>
			`Unexpected selector "${target}" grouped with "${owner}". Declare each entity in a separate rule.`,
		redeclared: (target: string, line: number) =>
			`Unexpected grouped declaration of "${target}" (also declared on line ${line}). Declare it separately.`,
	},
	schema,
}, (primary, secondary, { report, messages: ruleMessages, root, result }) => {
	const messages = mergeMessages(ruleMessages, secondary.messages);
	const bemOptions = createBemOptions(secondary);
	const analyses: SelectorListAnalysis[] = [];
	const scopes: BlockScopes = new Map();
	let canFix = secondary.autofix?.enabled && result.stylelint.config?.fix
		&& fileExtension(root.source?.input.file ?? result.opts.from ?? '')?.toLowerCase() !== 'sass';
	const standaloneSelectors = canFix && secondary.strict ? new Set<string>() : undefined;

	// Collect all selector-list analyses before reporting.
	// Default behavior needs the complete registry
	// to find declarations outside each group.
	root.walk((node) => {
		// An extension elsewhere in the stylesheet can add selectors to any of the rules we cross.
		if (canFix && isAtRule(node, ['extend'])) canFix = false;
		if (!isSelectorOwnerNode(node)) return;

		const analysis = analyzeSelectorList(node, bemOptions, scopes, secondary.allowGroups, secondary.strict);
		if (!analysis) return;
		analyses.push(analysis);
		// Even an unreachable declaration must prevent a duplicate rule in strict mode.
		if (standaloneSelectors && isRule(node) && node.selectors.length === 1) {
			analysis.selectors.forEach((range, selector) => standaloneSelectors.add(selector));
		}
	});

	const fixOptions = canFix
		? {
			...bemOptions,
			standaloneSelectors,
			isScss: isSassSyntax(root, result),
			isDisabled: createDisabledRangeChecker(result.stylelint, '@morev/bem/no-grouped-entities'),
		}
		: undefined;

	if (secondary.strict) {
		// Use the first distinct target as a reference
		// and report every later target against it.
		for (const analysis of analyses) {
			if (analysis.isAllowed || analysis.targets.size < 2) continue;
			const targets = [...analysis.targets];
			const [[owner]] = targets;
			const ownerSelector = analysis.groupedSelectorsByTarget?.get(owner) ?? owner;
			// The first branch has no diagnostic of its own but may also have a separate declaration.
			const fix = fixOptions && getGroupedEntityFix(analysis.node, getFixSelectors(analysis), fixOptions);

			for (const [entity, range] of targets.slice(1)) {
				const targetSelector = analysis.groupedSelectorsByTarget?.get(entity) ?? entity;
				report({
					...range,
					node: analysis.node,
					fix,
					message: () => messages.grouped(targetSelector, ownerSelector),
					messageArgs: ['grouped', targetSelector, ownerSelector],
				});
			}
		}
		return;
	}

	// States and pseudo-elements of one entity collapse
	// to a single target and do not form a group.
	for (const [groupIndex, analysis] of analyses.entries()) {
		if (analysis.isAllowed || analysis.targets.size < 2) continue;

		const matchBy = analysis.isLocalVariantGroup ? 'selectors' : 'targets';
		const redeclarations = new Map<string, SelectorListAnalysis>();
		// Multiple parent selectors can expand the same authored branch.
		const reported = new Set<number>();
		analysis[matchBy].forEach((range, key) => {
			if (reported.has(range.index)) return;

			const redeclaration = analyses.find((candidate, candidateIndex) => {
				// Between local variant groups, the later group reports the repeated selector.
				if (analysis.isLocalVariantGroup && candidate.isLocalVariantGroup && candidateIndex > groupIndex) return false;

				// Descendants share the declaration owner of the group.
				return candidate[matchBy].has(key)
					&& !isNodeWithin(candidate.node, analysis.node, { inclusive: true });
			});
			if (!redeclaration) return;
			redeclarations.set(key, redeclaration);
			reported.add(range.index);
		});
		if (isEmpty(redeclarations)) continue;

		const fix = fixOptions && getGroupedEntityFix(analysis.node, getFixSelectors(analysis, redeclarations), fixOptions);
		const { raw } = getRuleContentMeta(analysis.node);
		redeclarations.forEach((redeclaration, key) => {
			const range = analysis[matchBy].get(key)!;
			const redeclarationRange = redeclaration[matchBy].get(key)!;
			const redeclarationLine = redeclaration.node.positionBy({ index: redeclarationRange.index }).line;
			let selectorRange = analysis.isLocalVariantGroup ? range : undefined;
			const variantBases = analysis.variantBasesByTarget;
			const variantBase = selectorRange ? undefined : variantBases?.get(key);
			if (variantBase && variantBases && [...variantBases].some(([entity, base]) => {
				return entity !== key && base === variantBase;
			})) {
				for (const [selector, branchRange] of analysis.selectors) {
					if (branchRange.index > range.index || branchRange.endIndex < range.endIndex) continue;
					if (branchRange.index === range.index && branchRange.endIndex === range.endIndex) continue;

					// Use the branches that contain the two entity occurrences already matched by the rule.
					const repeatedBranch = redeclaration.selectors.get(selector);
					if (!repeatedBranch || repeatedBranch.index > redeclarationRange.index
						|| repeatedBranch.endIndex < redeclarationRange.endIndex) continue;

					selectorRange = branchRange;
					break;
				}
			}
			const target = selectorRange ? raw.slice(selectorRange.index, selectorRange.endIndex) : key;

			const { index, endIndex } = selectorRange ?? range;
			report({
				index, endIndex,
				node: analysis.node,
				fix,
				message: messages.redeclared(target, redeclarationLine),
				messageArgs: ['redeclared', target, redeclarationLine],
			});
		});
	}
});
