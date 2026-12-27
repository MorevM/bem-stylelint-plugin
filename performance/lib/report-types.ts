import type { RuleSource } from '../../scripts/affected/types.ts';

/**
 * A revision measured by the performance runner.
 */
type RevisionLabel = 'base' | 'candidate';

/**
 * Timings from matched runs of both revisions, in milliseconds.
 */
type Samples = Record<RevisionLabel, number[]>;

/**
 * Settings that decide workload size and comparison thresholds.
 */
type Protocol = {
	/**
	 * Stylelint version used by benchmark revisions.
	 */
	stylelint: string;

	/**
	 * Warm-up iterations before each measured batch.
	 */
	warmups: number;

	/**
	 * Number of paired timing samples.
	 */
	samples: number;

	/**
	 * Target duration for one measured batch, in milliseconds.
	 */
	batchTargetMs: number;

	/**
	 * Number of fresh pairs used to confirm a screened change.
	 */
	confirmationPairs: number;

	/**
	 * Minimum meaningful difference in milliseconds.
	 */
	minimumMs: number;

	/**
	 * Minimum meaningful difference as a percentage.
	 */
	minimumPercent: number;

	/**
	 * Required directional agreement for a confirmed change.
	 */
	minimumConfirmationPercent: number;
};

/**
 * Status assigned after a workload has run.
 */
type MeasurementStatus = 'compared' | 'not comparable' | 'failed';

/**
 * Summary values for one revision's timing samples.
 */
type SampleStatistics = {
	/**
	 * Middle sample after sorting.
	 */
	median: number;

	/**
	 * Smallest sample.
	 */
	min: number;

	/**
	 * Largest sample.
	 */
	max: number;
};

/**
 * Timing summary used in terminal and Markdown reports.
 */
type TimingStatistics = {
	/**
	 * Summary for the base revision, when a baseline exists.
	 */
	base: SampleStatistics | null;

	/**
	 * Summary for the candidate revision.
	 */
	candidate: SampleStatistics | null;

	/**
	 * Median candidate-minus-base duration, in milliseconds.
	 */
	delta: number | null;

	/**
	 * Median candidate-minus-base duration as a percentage.
	 */
	percent: number | null;

	/**
	 * Count of same-direction sub-threshold pairs.
	 */
	unanimousPairs?: number;
};

/**
 * Per-launch-order result from a confirmation pass.
 */
type ConfirmationOrder = {
	/**
	 * Pairs beyond the practical threshold.
	 */
	hits: number;

	/**
	 * Pairs measured with this first revision.
	 */
	pairs: number;
};

/**
 * Additional independent measurements used to confirm a directional change.
 */
type Confirmation = {
	/**
	 * Direction under test.
	 */
	direction: 1 | -1;

	/**
	 * Fresh paired samples.
	 */
	samples: Samples;

	/**
	 * Revision run first in each fresh pair.
	 */
	first: RevisionLabel[];

	/**
	 * Agreement grouped by first revision.
	 */
	byOrder?: Record<RevisionLabel, ConfirmationOrder>;

	/**
	 * Number of confirmation pairs beyond the threshold.
	 */
	hits?: number;

	/**
	 * Probability before correction for multiple comparisons.
	 */
	probability?: number;

	/**
	 * Holm-adjusted probability.
	 */
	adjustedProbability?: number;
};

/**
 * One performance workload and its measured result.
 */
type MeasurementResult = {
	/**
	 * Stable workload identifier.
	 */
	id: string;

	/**
	 * Whether the workload was compared, skipped or failed.
	 */
	status: MeasurementStatus;

	/**
	 * Samples from the regular measurement pass.
	 */
	samples: Samples;

	/**
	 * Revision run first in each regular pair.
	 */
	first?: RevisionLabel[];

	/**
	 * Reason for an unavailable comparison or failure.
	 */
	reason?: string;

	/**
	 * Iterations in each measured batch.
	 */
	iterations?: number;

	/**
	 * Fresh measurements for a screened change.
	 */
	confirmation?: Confirmation;

	/**
	 * Values derived from regular or confirmation samples.
	 */
	statistics?: TimingStatistics;

	/**
	 * Confirmed practical direction.
	 */
	verdict?: 'slower' | 'faster';
};

/**
 * Details of the machine and package used for one comparison.
 */
type ReportEnvironment = {
	/**
	 * Package manager identity from the invoking environment.
	 */
	packageManager?: string;

	/**
	 * Node.js version.
	 */
	node: string;

	/**
	 * Installed Stylelint version.
	 */
	stylelint: string;

	/**
	 * Operating system platform.
	 */
	os: string;

	/**
	 * Operating system release.
	 */
	release: string;

	/**
	 * Processor architecture.
	 */
	arch: string;

	/**
	 * Processor model, when reported by Node.js.
	 */
	cpu?: string;

	/**
	 * Number of logical processors.
	 */
	logicalCpus: number;
};

/**
 * Serializable result written by the performance runner.
 */
type Report = {
	/**
	 * Merge base used for the comparison.
	 */
	base: string;

	/**
	 * Candidate revision.
	 */
	candidate: string;

	/**
	 * Uncommitted paths included in the candidate.
	 */
	dirty: string[];

	/**
	 * Hash of the candidate's uncommitted paths.
	 */
	workingTreeHash?: string;

	/**
	 * Measurement protocol.
	 */
	protocol: Protocol;

	/**
	 * Machine and package information.
	 */
	environment?: ReportEnvironment;

	/**
	 * Selected workload reasons.
	 */
	selection?: Record<string, string[]>;

	/**
	 * Measured workloads.
	 */
	results: MeasurementResult[];

	/**
	 * Runtime source comparison for each rule.
	 */
	ruleSources?: Record<string, RuleSource>;

	/**
	 * Source comparison failure that did not prevent measurements.
	 */
	ruleSourceError?: string;

	/**
	 * Runner failure outside an individual workload.
	 */
	error?: string;
};

/**
 * Presentation only needs the outcome and the statistics available for each workload.
 */
type ReportView = Pick<Report, 'ruleSources' | 'error'> & {
	/**
	 * Failed workloads can have no samples or timing summary.
	 */
	results: Array<Pick<MeasurementResult, 'id' | 'status' | 'statistics' | 'confirmation' | 'verdict'>>;
};

export type {
	MeasurementResult,
	MeasurementStatus,
	Protocol,
	Report,
	ReportView,
	RevisionLabel,
	Samples,
	TimingStatistics,
};
