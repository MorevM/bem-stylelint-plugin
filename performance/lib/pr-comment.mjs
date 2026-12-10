import { lstat, readFile } from 'node:fs/promises';
import { markdownReport } from './report-tables.mjs';

async function targetPullRequest(github, context) {
	const run = context.payload.workflow_run;
	const targets = (run.pull_requests ?? []).filter((pr) => pr.base.repo.id === context.payload.repository.id);
	if (targets.length === 1) return targets[0].number;
	if (targets.length || !run.head_repository) return;

	// Fork runs can omit pull_requests. Match GitHub's branch identity at the time of the run,
	// including a PR that received another commit or closed before the measurements finished.
	const pulls = await github.paginate(github.rest.pulls.list, {
		...context.repo, state: 'all', base: 'master', head: `${run.head_repository.owner.login}:${run.head_branch}`,
		per_page: 100,
	});
	const matches = pulls.filter((pr) => pr.head.repo?.id === run.head_repository.id && pr.head.ref === run.head_branch
		&& pr.created_at <= run.created_at && (!pr.closed_at || pr.closed_at >= run.created_at));
	if (matches.length === 1) return matches[0].number;
}

export async function publishComment(github, context, core, reportFile) {
	const run = context.payload.workflow_run;
	const number = await targetPullRequest(github, context);
	if (!number) throw new Error('Could not identify one pull request for this performance comparison.');
	const issue = { ...context.repo, issue_number: number };
	const marker = `<!-- performance-run:${run.id}:${run.run_attempt} -->`;
	for await (const { data } of github.paginate.iterator(github.rest.issues.listComments, { ...issue, per_page: 100 })) {
		if (data.some((comment) => comment.user?.login === 'github-actions[bot]' && comment.body?.endsWith(marker))) return;
	}

	const runLink = `[Run ${run.run_number}, attempt ${run.run_attempt}](${run.html_url}/attempts/${run.run_attempt})`;
	let summary = 'No measurement report was available.';
	if (reportFile) {
		try {
			const info = await lstat(reportFile);
			if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('Unexpected artifact size or type');
			const report = JSON.parse(await readFile(reportFile, 'utf8'));
			if (!Array.isArray(report.results) || report.results.length > 500) throw new Error('Unexpected result count');
			const markdown = markdownReport(report);
			if (markdown.length > 60_000) throw new Error('Report exceeds the comment length limit');
			summary = markdown;
		} catch {
			core.warning('The performance artifact could not be formatted. See the run for the original report.');
			summary = 'The measurement report could not be displayed.';
		}
	}
	const body = ['## Performance comparison', `${runLink} · \`${run.head_sha.slice(0, 8)}\` · ${run.conclusion}`,
		summary, marker].join('\n\n');
	await github.rest.issues.createComment({ ...issue, body });
}
