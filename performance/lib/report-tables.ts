import { stripVTControlCharacters } from 'node:util';
import type { ReportView } from './report-types.ts';

/**
 * One presentation section with labels followed by the timing columns.
 */
type ReportTable = {
	/**
	 * Group shown above the timing table.
	 */
	title: 'Project' | 'Rules';

	/**
	 * Label columns before the common timing columns.
	 */
	headers: string[];

	/**
	 * Labels and formatted timing cells in display order.
	 */
	rows: string[][];
};

const fixed = (value: number | null | undefined) => {
	return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—';
};
const signed = (value: number) => `${value > 0 ? '+' : ''}${fixed(value)}`;
const markdownRow = (cells: string[]) => `| ${cells.join(' | ')} |`;

function pairCount(hits: number | undefined, pairs: number | undefined) {
	if (hits === undefined || pairs === undefined) return;
	if (Number.isSafeInteger(hits) && Number.isSafeInteger(pairs) && hits >= 0 && hits <= pairs) {
		return `${hits}/${pairs}`;
	}
}

// PR artifacts may contain mentions or Markdown. Render unusual labels as literal code.
function markdownLabel(label: string) {
	if (/^[\w \-/]*$/u.test(label)) return label;
	const literal = label.replaceAll(/[^\w \-/]/gu, (char) => `&#${char.codePointAt(0) ?? 0};`);
	return `<code>${literal}</code>`;
}

export function codeLabel(report: Pick<ReportView, 'ruleSources'>, rule: string) {
	const source = report.ruleSources?.[rule];
	return source === 'changed' || source === 'unchanged' ? `code ${source}` : 'code unknown';
}

export function reportTables({ results }: Pick<ReportView, 'results'>): ReportTable[] {
	const project: ReportTable = { title: 'Project', headers: ['Run'], rows: [] };
	const rules: ReportTable = { title: 'Rules', headers: ['Rule', 'Scenario', 'Mode'], rows: [] };
	let previousRule: string | undefined;
	for (const { id, status, statistics, confirmation, verdict } of results) {
		const [rule = '', ...parts] = stripVTControlCharacters(id).replaceAll(/\s+/gu, ' ').split('/');
		const mode = parts.pop() ?? '';
		const isProject = rule === 'project';
		const table = isProject ? project : rules;
		const label = isProject ? [mode] : [previousRule === rule ? '' : rule, parts.join(' / '), mode];
		previousRule = rule;
		const base = statistics?.base?.median;
		const candidate = statistics?.candidate?.median;
		let change;
		if (status === 'failed') change = 'Failed';
		else if (status === 'not comparable') change = 'No baseline';
		else if (status === 'compared' && statistics && typeof base === 'number' && Number.isFinite(base)
			&& typeof candidate === 'number' && Number.isFinite(candidate)) {
			const delta = statistics.delta ?? candidate - base;
			const percent = statistics.percent === undefined ? (base > 0 ? delta / base * 100 : null) : statistics.percent;
			change = `${signed(delta)} ms`;
			if (typeof percent === 'number' && Number.isFinite(percent)) change += ` (${signed(percent)}%)`;
			const total = pairCount(confirmation?.hits, confirmation?.samples?.base?.length);
			if (total) change += ` · ${total} pairs`;
			if (verdict === 'slower' || verdict === 'faster') {
				change += ` · ${verdict}`;
			} else if (confirmation?.byOrder) {
				const { base: baseGroup, candidate: candidateGroup } = confirmation.byOrder;
				const baseFirst = pairCount(baseGroup?.hits, baseGroup?.pairs);
				const candidateFirst = pairCount(candidateGroup?.hits, candidateGroup?.pairs);
				if (baseFirst && candidateFirst) change += ` (base first ${baseFirst}, candidate first ${candidateFirst})`;
			}
			const pairs = statistics.unanimousPairs;
			if (pairs && Number.isSafeInteger(pairs) && pairs > 0) {
				change += ` · ${pairs}/${pairs} pairs took ${delta > 0 ? 'longer' : 'less time'}`;
			}
		} else throw new Error('Invalid performance comparison');
		table.rows.push([...label, fixed(base), fixed(candidate), change]);
	}
	return [project, rules].filter(({ rows }) => rows.length);
}

export const timingHeaders = ['Base (ms)', 'Candidate (ms)', 'Paired change'];

export function markdownReport(report: ReportView) {
	const sections = reportTables(report).map(({ title, headers, rows }) => {
		const body = [];
		for (const [index, row] of rows.entries()) {
			if (title === 'Rules' && index && row[0]) body.push(markdownRow(['&nbsp;', ...row.slice(1).map(() => '')]));
			const labels = row.slice(0, headers.length).map((cell) => markdownLabel(cell));
			if (title === 'Rules' && row[0]) {
				const badge = codeLabel(report, row[0]);
				labels[0] += badge === 'code changed' ? ` · **${badge}**` : ` · ${badge}`;
			}
			const times = row.slice(headers.length);
			const finalTiming = times.at(-1);
			if (finalTiming && / · (?:faster|slower)$/u.test(finalTiming)) times[times.length - 1] = `**${finalTiming}**`;
			body.push(markdownRow([...labels, ...times]));
		}
		return [
			`### ${title}`, '', markdownRow([...headers, ...timingHeaders]),
			markdownRow([...headers.map(() => '---'), ...timingHeaders.map(() => '---:')]),
			...body,
		].join('\n');
	});
	return [
		report.error && 'Performance comparison failed. See the run log for details.',
		...sections,
		!sections.length && 'No workloads measured.',
	].filter(Boolean).join('\n\n');
}
