import { stripVTControlCharacters } from 'node:util';

const fixed = (value) => (Number.isFinite(value) ? value.toFixed(2) : '—');
const signed = (value) => `${value > 0 ? '+' : ''}${fixed(value)}`;
const markdownRow = (cells) => `| ${cells.join(' | ')} |`;

function pairCount(hits, pairs) {
	if (Number.isSafeInteger(hits) && Number.isSafeInteger(pairs) && hits >= 0 && hits <= pairs) {
		return `${hits}/${pairs}`;
	}
}

// PR artifacts may contain mentions or Markdown. Render unusual labels as literal code.
function markdownLabel(label) {
	if (/^[\w \-/]*$/u.test(label)) return label;
	const literal = label.replaceAll(/[^\w \-/]/gu, (char) => `&#${char.codePointAt(0)};`);
	return `<code>${literal}</code>`;
}

export function codeLabel(report, rule) {
	const source = report.ruleSources?.[rule];
	return ['changed', 'unchanged'].includes(source) ? `code ${source}` : 'code unknown';
}

export function reportTables({ results }) {
	const project = { title: 'Project', headers: ['Run'], rows: [] };
	const rules = { title: 'Rules', headers: ['Rule', 'Scenario', 'Mode'], rows: [] };
	let previousRule;
	for (const { id, status, statistics, confirmation, verdict } of results) {
		const [rule, ...parts] = stripVTControlCharacters(id).replaceAll(/\s+/gu, ' ').split('/');
		const mode = parts.pop();
		const isProject = rule === 'project';
		const table = isProject ? project : rules;
		const label = isProject ? [mode] : [previousRule === rule ? '' : rule, parts.join(' / '), mode];
		previousRule = rule;
		const base = statistics?.base?.median;
		const candidate = statistics?.candidate?.median;
		let change;
		if (status === 'failed') change = 'Failed';
		else if (status === 'not comparable') change = 'No baseline';
		else if (status === 'compared' && Number.isFinite(base) && Number.isFinite(candidate)) {
			const delta = statistics.delta ?? candidate - base;
			const percent = 'percent' in statistics ? statistics.percent : (base > 0 ? delta / base * 100 : null);
			change = `${signed(delta)} ms`;
			if (Number.isFinite(percent)) change += ` (${signed(percent)}%)`;
			const total = pairCount(confirmation?.hits, confirmation?.samples?.base?.length);
			if (total) change += ` · ${total} pairs`;
			if (['slower', 'faster'].includes(verdict)) {
				change += ` · ${verdict}`;
			} else if (confirmation?.byOrder) {
				const { base: baseGroup, candidate: candidateGroup } = confirmation.byOrder;
				const baseFirst = pairCount(baseGroup?.hits, baseGroup?.pairs);
				const candidateFirst = pairCount(candidateGroup?.hits, candidateGroup?.pairs);
				if (baseFirst && candidateFirst) change += ` (base first ${baseFirst}, candidate first ${candidateFirst})`;
			}
			if (Number.isSafeInteger(statistics.unanimousPairs) && statistics.unanimousPairs > 0) {
				const pairs = statistics.unanimousPairs;
				change += ` · ${pairs}/${pairs} pairs took ${delta > 0 ? 'longer' : 'less time'}`;
			}
		} else throw new Error('Invalid performance comparison');
		table.rows.push([...label, fixed(base), fixed(candidate), change]);
	}
	return [project, rules].filter(({ rows }) => rows.length);
}

export const timingHeaders = ['Base (ms)', 'Candidate (ms)', 'Paired change'];

export function markdownReport(report) {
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
			if (/ · (?:faster|slower)$/u.test(times.at(-1))) times[times.length - 1] = `**${times.at(-1)}**`;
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
