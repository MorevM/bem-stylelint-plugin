import { lstat, readFile } from 'node:fs/promises';
import { markdownReport } from './report-tables.ts';
import type { ReportView } from './report-types.ts';

// The workflow loads this module and report-tables.ts without installing dependencies.

/**
 * Fields needed to match a fork branch to a pull request at the time of a workflow run.
 */
type PullRequest = {
	/**
	 * Issue number for the comment.
	 */
	number: number;

	/**
	 * Repository and branch used to start the run.
	 */
	head: { repo?: { id: number }; ref: string };

	/**
	 * Start of the matching interval, in GitHub's ISO timestamp format.
	 */
	created_at: string;

	/**
	 * End of the matching interval, absent for open pull requests.
	 */
	closed_at?: string | null;
};

/**
 * Completed performance run from a workflow_run event.
 */
type WorkflowRun = {
	/**
	 * Stable across attempts, used to identify duplicate comments.
	 */
	id: number;

	/**
	 * Human-readable number within the performance workflow.
	 */
	run_number: number;

	/**
	 * Distinguishes reruns of the same workflow.
	 */
	run_attempt: number;

	/**
	 * Outcome displayed even if no artifact was produced.
	 */
	conclusion: string;

	/**
	 * Commit measured by this run.
	 */
	head_sha: string;

	/**
	 * Branch name without the owner prefix.
	 */
	head_branch: string;

	/**
	 * Source repository, unavailable after deletion.
	 */
	head_repository?: { id: number; owner: { login: string } } | null;

	/**
	 * Timestamp used to exclude later pull requests for the same branch.
	 */
	created_at: string;

	/**
	 * Direct associations can be missing for forks.
	 */
	pull_requests?: Array<{ number: number; base: { repo: { id: number } } }>;

	/**
	 * Link to the run before appending the attempt number.
	 */
	html_url: string;
};

/**
 * GitHub Actions context provided by actions/github-script.
 */
type ActionsContext = {
	/**
	 * Destination for REST requests.
	 */
	repo: { owner: string; repo: string };

	/**
	 * The trusted repository and the run that produced the artifact.
	 */
	payload: { workflow_run: WorkflowRun; repository: { id: number } };
};

/**
 * Only bot comments ending in the run marker prevent duplicate publication.
 */
type IssueComment = {
	/**
	 * Deleted accounts can be missing.
	 */
	user?: { login: string } | null;

	/**
	 * Raw Markdown including the hidden run marker.
	 */
	body?: string;
};

/**
 * REST operations used by this workflow's actions/github-script step.
 */
type Github = {
	/**
	 * Load matching pull requests or stream comment pages until a duplicate is found.
	 */
	paginate: ((request: unknown, parameters: Record<string, unknown>) => Promise<PullRequest[]>) & {
		/**
		 * Each page contains the original comment bodies.
		 */
		iterator: (request: unknown, parameters: Record<string, unknown>) => AsyncIterable<{ data: IssueComment[] }>;
	};

	/**
	 * Octokit endpoints provided by the action.
	 */
	rest: {
		/**
		 * PR comments use the issues API.
		 */
		issues: {
			/**
			 * Publish the summary and the hidden marker together.
			 */
			createComment: (params: ActionsContext['repo'] & { issue_number: number; body: string }) => Promise<unknown>;

			/**
			 * Passed to the pagination iterator.
			 */
			listComments: unknown;
		};

		/**
		 * Fallback lookup for fork runs.
		 */
		pulls: { list: unknown };
	};
};

async function targetPullRequest(github: Github, context: ActionsContext) {
	const run = context.payload.workflow_run;
	const targets = (run.pull_requests ?? []).filter((pr) => pr.base.repo.id === context.payload.repository.id);
	if (targets.length === 1) return targets[0].number;
	if (targets.length || !run.head_repository) return;
	const repository = run.head_repository;

	// Fork runs can omit pull_requests. Match GitHub's branch identity at the time of the run,
	// including a PR that received another commit or closed before the measurements finished.
	const pulls = await github.paginate(github.rest.pulls.list, {
		...context.repo,
		state: 'all',
		base: 'master',
		head: `${repository.owner.login}:${run.head_branch}`,
		per_page: 100,
	});
	const matches = pulls.filter((pr) => pr.head.repo?.id === repository.id && pr.head.ref === run.head_branch
		&& pr.created_at <= run.created_at && (!pr.closed_at || pr.closed_at >= run.created_at));
	if (matches.length === 1) return matches[0].number;
}

export async function publishComment(
	github: Github, context: ActionsContext,
	core: { warning: (message: string) => void }, reportFile?: string,
) {
	const run = context.payload.workflow_run;
	const number = await targetPullRequest(github, context);
	if (!number) throw new Error('Could not identify one pull request for this performance comparison.');
	const issue = { ...context.repo, issue_number: number };
	const marker = `<!-- performance-run:${run.id}:${run.run_attempt} -->`;
	const pages = github.paginate.iterator(github.rest.issues.listComments, { ...issue, per_page: 100 });
	for await (const { data } of pages) {
		if (data.some((comment) => comment.user?.login === 'github-actions[bot]' && comment.body?.endsWith(marker))) return;
	}

	const runLink = `[Run ${run.run_number}, attempt ${run.run_attempt}](${run.html_url}/attempts/${run.run_attempt})`;
	let summary = 'No measurement report was available.';
	if (reportFile) {
		try {
			const info = await lstat(reportFile);
			if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('Unexpected artifact size or type');
			const report = JSON.parse(await readFile(reportFile, 'utf8')) as ReportView;
			if (!Array.isArray(report.results) || report.results.length > 500) {
				throw new Error('Unexpected result count');
			}
			const markdown = markdownReport(report);
			if (markdown.length > 60_000) throw new Error('Report exceeds the comment length limit');
			summary = markdown;
		} catch {
			core.warning('The performance artifact could not be formatted. See the run for the original report.');
			summary = 'The measurement report could not be displayed.';
		}
	}
	const body = [
		'## Performance comparison', `${runLink} · \`${run.head_sha.slice(0, 8)}\` · ${run.conclusion}`,
		summary, marker,
	].join('\n\n');
	await github.rest.issues.createComment({ ...issue, body });
}

export type { WorkflowRun };
