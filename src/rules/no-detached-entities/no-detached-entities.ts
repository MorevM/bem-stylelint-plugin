import { fileExtension, isEmpty, isUndefined, quote, tsObject } from '@morev/utils';
import { resolveBemSelectorTarget } from '#modules/bem';
import { isAtRule, isRoot, isSelectorOwnerNode } from '#modules/postcss';
import { createBemOptions, createRule, isSassSyntax, mergeMessages } from '#modules/rule-utils';
import { getResolvedNodesSourceRange, resolveSelectorNodes, selectorNodesToString } from '#modules/selectors';
import { createPatternMatcher, normalizeSelectorWhitespace } from '#modules/shared';
import { schema } from './no-detached-entities.schema.ts';
import { createDeclarationContexts } from './utils/create-declaration-contexts.ts';
import { createNestingContext } from './utils/create-nesting-context.ts';
import { createNestingSuggestion } from './utils/create-nesting-suggestion/create-nesting-suggestion.ts';
import { getDetachedEntityFix } from './utils/get-detached-entity-fix/get-detached-entity-fix.ts';
import type { Node } from 'postcss';
import type { BemEntity } from '#modules/bem';
import type { NestingSuggestion } from './no-detached-entities.schema.ts';
import type { Owner } from './no-detached-entities.types.ts';
import type { DeclarationContext } from './utils/create-declaration-contexts.ts';
import type { DetachedBranch } from './utils/get-detached-entity-fix/get-detached-entity-fix.ts';

/**
 * One diagnostic that must be resolved by the same edit as its sibling branches.
 */
type FixBranch = DetachedBranch & {
	/**
	 * Reports the original range and its ownership information.
	 */
	reportViolation: (fix?: () => void) => void;
};

/**
 * Returns the block or element extended by a modifier.
 *
 * @param   entity   BEM modifier or modifier value.
 *
 * @returns          Selector of its base block or element.
 */
const getBaseEntitySelector = (entity: BemEntity) => {
	return `${entity.block.selector}${entity.element?.selector ?? ''}`;
};

/**
 * Returns the modifier-name selector extended by a modifier value.
 *
 * @param   entity   BEM modifier value.
 *
 * @returns          Selector of its modifier name.
 */
const getModifierNameSelector = (entity: BemEntity) => {
	return `${getBaseEntitySelector(entity)}${entity.modifierName?.selector ?? ''}`;
};

/**
 * Formats a parent with its declaration location when known.
 *
 * @param   owner   Display selector and its nearest compatible declaration location.
 *
 * @returns         Owner description for a diagnostic or nesting path.
 */
const formatOwner = (owner: Owner) => {
	const selector = quote(owner.selector);
	return isUndefined(owner.line) ? selector : `${selector} (line ${owner.line})`;
};

export default createRule({
	name: 'no-detached-entities',
	meta: {
		category: 'Entity structure',
		categoryOrder: 2,
		isScssOnly: false,
		description: 'Requires BEM entities and their local extensions to be declared within their lexical owners.',
		deprecated: false,
		fixable: true,
	},
	messages: {
		detached: (
			selector: string,
			owners: readonly Owner[],
			path: readonly Owner[],
			suggestion: NestingSuggestion = createNestingSuggestion(selector, owners, path),
		) => {
			if (!isEmpty(suggestion.steps)) {
				const steps = suggestion.steps.map((step) => formatOwner(step));
				return `Expected nesting: ${steps.join(' → ')}.`;
			}

			const expected = suggestion.parents.map((parent) => formatOwner(parent)).join(' or ');
			return `Expected ${quote(suggestion.target)} to be nested inside ${expected}.`;
		},
	},
	schema,
}, function check(primary, secondary, ruleContext) {
	const { report, messages: ruleMessages, result, root } = ruleContext;

	/**
	 * Direct calls to `rule.messages.detached` can omit the suggestion.
	 * The rule always supplies it to custom callbacks.
	 */
	type DetachedMessage = (...args: Required<Parameters<typeof ruleMessages.detached>>) => string;

	const messages = mergeMessages<{ detached: DetachedMessage }>(ruleMessages, secondary.messages);
	const bemOptions = createBemOptions(secondary);
	const isIgnored = createPatternMatcher(secondary.ignore, normalizeSelectorWhitespace);

	const isSass = isSassSyntax(root, result);
	const { config } = result.stylelint;
	const extension = fileExtension(root.source?.input.file ?? result.opts.from ?? '')?.toLowerCase();
	const canFix = secondary.autofix?.enabled && config?.fix
		&& !config.rules?.['@morev/bem/no-detached-entities']?.[1]?.disableFix
		&& (isSass ? extension !== 'sass' : extension === 'css' || (!extension && !config.customSyntax));
	const disabledRanges = canFix ? tsObject.values(result.stylelint.disabledRanges).flat() : [];
	// Stylelint 16 and 17 run once. Their disable ranges refer to the original source.
	const needsRecheck = canFix && isUndefined(result.stylelint.code);
	const scopes = canFix && (!needsRecheck || isEmpty(disabledRanges)) ? new Map<Node, Set<string>>() : undefined;
	const fixes: Array<() => void> = [];
	const prepends: Array<() => void> = [];
	const remaining = new Set<() => void>();
	let hasExtend = false;
	let didFix = false;

	// Defer ownership checks until all declarations and shared ancestors are known.
	const pendingReports: Array<() => void> = [];

	const getDeclarationContext = createDeclarationContexts();
	const nestingContexts = new Map<DeclarationContext, ReturnType<typeof createNestingContext>>();

	// First collect declaration evidence and queue candidate violations.
	// Checking ownership after traversal lets later declarations satisfy conditions and supply diagnostic locations.
	root.walk((node) => {
		if (scopes && isAtRule(node, ['extend'])) hasExtend = true;
		if (!isSelectorOwnerNode(node)) return;

		// In CSS each group rule can own its own copy of the complete class.
		// In SCSS an outer declaration can activate "exists" inside an at-rule.
		const scope = isSass ? root : node.parent ?? root;
		if (scopes && !scopes.has(scope)) scopes.set(scope, new Set());
		const reserved = scopes?.get(scope);
		const reportedViolations = new Set<string>();
		const lexicalOwners = new Set<string>();

		const fixBranches: FixBranch[] = [];
		const branches = resolveSelectorNodes({ node }, ['lexicalParent', 'source']);
		branches.forEach(({ lexicalParent, replacements, resolved, source }) => {
			// A bare `&` refers to the entity at its original declaration.
			if (replacements.some(({ type }) => type === 'nesting')) {
				const authored = source.filter((part) => part.type !== 'comment');
				if (authored.length === 1 && authored[0]?.type === 'nesting') return;
			}

			const target = resolveBemSelectorTarget(resolved, bemOptions);
			if (target.status !== 'resolved') return;

			const { compound, context, entity, entityNode } = target;
			const declarationContext = getDeclarationContext(node, resolved.slice(0, resolved.indexOf(compound[0])));
			if (!nestingContexts.has(declarationContext)) {
				nestingContexts.set(declarationContext, createNestingContext(
					secondary.nesting, isIgnored, declarationContext, bemOptions.isUtilityClass,
				));
			}
			// Structural siblings share one context; only declaration lookup can reach compatible outer contexts.
			const nestingContext = nestingContexts.get(declarationContext)!;
			// Combinators expanded from `&` belong to an inherited relation, not to this declaration.
			// Authored relations, including implicit descendants and interpolated selectors, stay outside this rule.
			const hasOwnRelation = !isEmpty(context) && resolved.some((resolvedNode) => {
				if (resolvedNode.type !== 'combinator') return false;

				return !replacements.some(({ type, resolvedRange: [start, end] }) => {
					return type === 'nesting' && resolvedNode.sourceIndex >= start && resolvedNode.sourceIndex < end;
				});
			});

			// Base and modifier classes can describe one entity in the same compound.
			// Exclude those classes when detecting extra states and qualifiers.
			const ancestorEntitySelectors = new Set<string>();
			if (entity.modifierName) ancestorEntitySelectors.add(getBaseEntitySelector(entity));
			if (entity.modifierValue) ancestorEntitySelectors.add(getModifierNameSelector(entity));

			const localExtensions = compound.filter((compoundNode) => {
				if (compoundNode === entityNode || compoundNode.type === 'comment') return false;

				if (compoundNode.type !== 'class' || bemOptions.isUtilityClass?.(compoundNode.value)) return true;
				return !ancestorEntitySelectors.has(`.${compoundNode.value}`);
			});
			const hasLocalExtension = !isEmpty(localExtensions);

			if (reserved && !hasLocalExtension) {
				reserved.add(entity.bemSelector);
				if (isSass) {
					for (const ancestor of ancestorEntitySelectors) reserved.add(ancestor);
				}
			}

			// Only explicit entity targets supply locations; context classes and states do not.
			// Unmapped inherited targets are not new declarations of their ancestor.
			const entityRange = hasLocalExtension ? undefined : getResolvedNodesSourceRange([entityNode]);
			const declarationLine = entityRange ? node.positionBy({ index: entityRange.index }).line : undefined;
			nestingContext.register(entity, node, declarationLine, !hasLocalExtension && !hasOwnRelation);

			// Contextual and ignored declarations still supply evidence for other targets.
			// Local selectors also participate under inherited context; CSS retains local extension checks.
			if (hasOwnRelation) return;
			if (isIgnored(entity.bemSelector)) return;
			if (!isSass && !hasLocalExtension) return;

			// Use the authored parent: `@at-root` can change emitted ancestry without changing lexical ownership.
			let owner: string | undefined;
			if (lexicalParent) {
				const ownerTarget = resolveBemSelectorTarget(lexicalParent, bemOptions);
				if (ownerTarget.status === 'unknown') return;

				owner = ownerTarget.status === 'resolved' ? ownerTarget.entity.bemSelector : undefined;
				if (owner) lexicalOwners.add(owner);
			}

			// Capture this branch's lexical owner now, then evaluate its policy against the completed registry.
			pendingReports.push(() => {
				const expectedOwners = hasLocalExtension ? [entity.bemSelector] : nestingContext.getOwners(entity.bemSelector);
				if (isEmpty(expectedOwners)) return;
				if (owner && expectedOwners.includes(owner)) return;

				const compoundRange = getResolvedNodesSourceRange(compound);
				if (!compoundRange) return;

				// One authored selector can expand under several parents; report it once if any expansion fails.
				const selector = selectorNodesToString(compound);
				const violationKey = [compoundRange.index, compoundRange.endIndex].join(':');
				if (reportedViolations.has(violationKey)) return;
				reportedViolations.add(violationKey);

				// Existing owners give a direct destination; otherwise show the shortest chain of missing wrappers.
				const owners = expectedOwners.map((expectedOwner) => ({
					selector: expectedOwner,
					line: nestingContext.getDeclarationLine(expectedOwner, node),
				}));

				const path = isSass
					&& owners.every((expectedOwner) => isUndefined(expectedOwner.line))
					? nestingContext.getOwnerChain(entity.bemSelector, hasLocalExtension, node)
					: [];

				// A shared prefix alone does not imply ancestry (`.card__title` and `.card__title-text`).
				const enclosing = isSass && owner && (owner === entity.block.selector || ancestorEntitySelectors.has(owner))
					? owner
					: undefined;
				const suggestion = createNestingSuggestion(selector, owners, path, enclosing, lexicalOwners.size > 1);

				// A longer path means the entity itself also needs to move.
				// Inherited qualifiers may have no source range of their own.
				const extensionRange = hasLocalExtension
					? getResolvedNodesSourceRange(localExtensions)
					: null;
				const reportViolation = (fix?: () => void) => report({
					...(isEmpty(suggestion.steps) ? extensionRange ?? compoundRange : compoundRange),
					node,
					fix,
					message: messages.detached(selector, owners, path, suggestion),
					messageArgs: ['detached', selector, owners, path, suggestion],
				});
				if (!reserved) return reportViolation();
				remaining.add(reportViolation);
				if (!extensionRange) return;
				const parent = isSass ? enclosing : '';
				if (isUndefined(parent)) return;
				if (branches.length > 1 && !isEmpty(suggestion.steps)) return;
				fixBranches.push({ ...extensionRange, selector: entity.bemSelector, reportViolation });

				// A partial edit would also change ignored or contextual selectors sharing this body.
				if (fixBranches.length !== branches.length || lexicalOwners.size > 1) return;
				const plan = getDetachedEntityFix(node, fixBranches, parent, disabledRanges);
				if (!plan) return;
				const candidates = isSass
					? fixBranches.map((branch) => nestingContext.registerFix(node, branch.selector, parent))
					: [];
				fixes.push(() => {
					// Multiple levels would combine unrelated element and modifier names across branches.
					if (branches.length > 1 && candidates.some(({ path: steps }) => steps?.length !== 1)) return;
					const fixPath = isSass ? candidates[0].path?.map((step) => step.selector) : [fixBranches[0].selector];
					if (!fixPath) return;
					const tryFix = (direction: -1 | 1) => {
						const wrap = plan({ path: fixPath, reserved, ...bemOptions, direction, hasExtend });
						if (!wrap) return false;
						fixBranches[0].reportViolation(() => {
							wrap();
							for (const branch of fixBranches) remaining.delete(branch.reportViolation);
							didFix = true;
						});
						return true;
					};
					if (!tryFix(-1)) prepends.push(() => tryFix(1));
				});
			});
		});
	});

	// Resolve queued checks with complete evidence, including later and ignored owner declarations.
	pendingReports.forEach((reportViolation) => reportViolation());

	// Start at each parent and work outwards so consecutive states retain their
	// source order both when appended to an earlier parent and prepended to a later one.
	const scssParents = isSass && scopes?.get(root);
	if (scssParents) nestingContexts.forEach((context) => context.resolveFixes(scssParents));
	fixes.forEach((fix) => fix());
	prepends.reverse().forEach((prepend) => prepend());
	if (isEmpty(remaining)) return;
	// A wrapper can shift both the warning range and the owner line quoted in its message.
	// Stylelint 18 already reparses the fixed stylesheet between passes.
	const { syntax } = result.opts;
	if (needsRecheck && didFix && syntax?.parse) {
		const fixed = syntax.parse(root.toString(syntax), result.opts);
		if (isRoot(fixed)) {
			check(primary, { ...secondary, autofix: undefined }, { ...ruleContext, root: fixed });
			return;
		}
	}
	remaining.forEach((reportViolation) => reportViolation());
});
