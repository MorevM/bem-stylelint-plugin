import type { Workload } from '../../performance/lib/workloads.ts';

/**
 * Named phases that can require a conservative affected-work check.
 */
export type CheckScope = 'rules' | 'tests' | 'scenarios' | 'typecheck' | 'package';

/**
 * Human-readable reasons grouped by the check they require.
 */
export type ChangeReasons = Record<CheckScope, string[]>;

/**
 * Callable used while classifying an input change.
 */
export type IncludeChange = (reason: string, checks?: CheckScope[]) => void;

/**
 * A runtime rule source comparison.
 */
export type RuleSource = 'changed' | 'unchanged' | 'unknown';

/**
 * A runtime input retained by one rule after bundling.
 */
export type RuleRuntime = {
	/**
	 * Whether the emitted runtime code changed.
	 */
	source: RuleSource;

	/**
	 * Files retained in the rule bundle.
	 */
	inputs?: string[];

	/**
	 * Reason bundling could not classify the rule.
	 */
	error?: string;
};

/**
 * Common fields used to choose a performance workload.
 */
export type SelectableWorkload = Pick<Workload, 'id' | 'rule' | 'files' | 'manifest' | 'rules'>;

/**
 * Inputs shared by the source and fixture selection phases.
 */
export type SelectionContext = {
	/**
	 * Repository root used as the candidate revision.
	 */
	headRoot: string;

	/**
	 * Extracted merge-base revision, when a comparison is available.
	 */
	baseRoot?: string;

	/**
	 * Changed or explicitly inspected repository paths.
	 */
	paths: string[];

	/**
	 * Candidate workloads.
	 */
	workloads: SelectableWorkload[];

	/**
	 * Workloads discovered in the base revision.
	 */
	before: SelectableWorkload[];

	/**
	 * Optional runtime selection supplied by affected test planning.
	 */
	fileRules?: Map<string, string[]>;
};
