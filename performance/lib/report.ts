import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { styleText } from 'node:util';
import { padEnd, padStart } from '@morev/utils';
import { confirmChanges, pairedStatistics } from './comparison.ts';
import { codeLabel, markdownReport, reportTables, timingHeaders } from './report-tables.ts';
import type { Report } from './report-types.ts';

export function saveReport(file: string, report: Report, summaryFile?: string) {
	confirmChanges(report.results, report.protocol);
	for (const row of report.results) {
		row.statistics = pairedStatistics(row.confirmation?.samples ?? row.samples, row.status, report.protocol);
		if (row.reason) console.error(`${row.id} (${row.status}): ${row.reason}`);
	}
	if (report.error) console.error(report.error);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
	const workingTree = report.dirty.length ? ' + local changes' : '';
	const revisions = `${report.base.slice(0, 8)} → ${report.candidate.slice(0, 8)}${workingTree}`;
	const output = [styleText('bold', 'Performance comparison'), revisions];
	for (const { title, headers, rows } of reportTables(report)) {
		const isGrouped = title === 'Rules';
		const start = isGrouped ? 1 : 0;
		const columns = [...headers.slice(start), ...timingHeaders];
		const widths = columns.map((name, index) => Math.max(name.length, ...rows.map((row) => row[index + start].length)));
		const align = (cells: string[]) => cells.map((cell, index) => {
			const pad = index + start < headers.length ? padEnd : padStart;
			const aligned = pad(cell, widths[index], ' ');
			if (index !== columns.length - 1) return aligned;
			if (cell === 'Failed') return styleText('red', aligned);
			if (cell.endsWith('faster')) return styleText('green', aligned);
			if (cell.endsWith('slower')) return styleText('red', aligned);
			return aligned;
		}).join('  ');
		output.push('', styleText('bold', title), align(columns), widths.map((width) => '─'.repeat(width)).join('  '));
		for (const [index, row] of rows.entries()) {
			if (isGrouped && row[0]) {
				if (index) output.push('');
				const badge = codeLabel(report, row[0]);
				const marker = styleText(badge === 'code changed' ? 'cyan' : 'dim', badge);
				output.push(`${styleText('bold', row[0])} · ${marker}`);
			}
			output.push(align(row.slice(start)));
		}
	}
	if (!report.results.length) output.push('', 'No workloads measured.');
	output.push('', `Report: ${file}`);
	process.stdout.write(`${output.join('\n')}\n`);
	if (summaryFile) {
		appendFileSync(summaryFile, `## Performance comparison\n\n${revisions}\n\n${markdownReport(report)}\n`);
	}
}
