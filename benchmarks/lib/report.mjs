import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function statistics(values) {
	if (!values.length) return null;
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const median = (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
	return { median, min: sorted[0], max: sorted.at(-1) };
}

const number = (value) => value?.toFixed(2) ?? '—';
const range = (stats) => (stats ? `${number(stats.min)}–${number(stats.max)}` : '—');

export function saveReport(file, report) {
	const lines = [
		'| Workload | Base ms | Candidate ms | Delta ms | Delta % | Min–max ms (base / candidate) | Status |',
		'| --- | ---: | ---: | ---: | ---: | --- | --- |',
	];
	for (const row of report.results) {
		const base = statistics(row.samples.base);
		const candidate = statistics(row.samples.candidate);
		const delta = row.status === 'compared' ? candidate.median - base.median : null;
		const percent = delta === null ? null : delta / base.median * 100;
		row.statistics = { base, candidate, delta, percent };
		const cells = [
			row.id, number(base?.median), number(candidate?.median), number(delta), number(percent),
			`${range(base)} / ${range(candidate)}`, row.status,
		];
		lines.push(`| ${cells.join(' | ')} |`);
		if (row.reason) console.error(`${row.id} (${row.status}): ${row.reason}`);
	}
	if (report.error) console.error(report.error);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
	const workingTree = report.dirty.length ? ' + local changes' : '';
	const summary = [
		`Base \`${report.base}\`, candidate \`${report.candidate}\`${workingTree}.`,
		report.error && 'Benchmark failed. See the report for the error.',
		report.results.length ? lines.join('\n') : 'No workloads measured.',
	].filter(Boolean).join('\n\n');
	process.stdout.write(`${summary}\nReport: ${file}\n`);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}
