import type {
	MeasurementResult,
	MeasurementStatus,
	Protocol,
	Samples,
	TimingStatistics,
} from './report-types.ts';

function median(values: number[]): number | null {
	if (!values.length) return null;
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}

function statistics(values: number[]): TimingStatistics['base'] {
	const middle = median(values);
	if (middle === null) return null;
	return { median: middle, min: Math.min(...values), max: Math.max(...values) };
}

function isBeyondThreshold(base: number, candidate: number, direction: 1 | -1, protocol: Protocol) {
	return direction * (candidate - base) > Math.max(protocol.minimumMs, base * protocol.minimumPercent / 100);
}

function signProbability(pairs: number, hits: number) {
	let combinations = 1;
	let tail = 1;
	for (let k = 1; k <= pairs - hits; k++) {
		combinations *= (pairs - k + 1) / k;
		tail += combinations;
	}
	return tail / 2 ** pairs;
}

export function pairedStatistics(samples: Samples, status: MeasurementStatus, protocol: Protocol): TimingStatistics {
	const { base, candidate } = samples;
	const isPaired = status === 'compared' && base.length > 0 && base.length === candidate.length;
	const differences = isPaired ? candidate.map((value, i) => value - base[i]) : [];
	const percentages = isPaired && base.every((value) => value > 0)
		? differences.map((delta, i) => delta / base[i] * 100)
		: [];
	const stats: TimingStatistics = {
		base: statistics(base), candidate: statistics(candidate),
		delta: median(differences), percent: median(percentages),
	};
	const { delta, percent } = stats;
	if ([protocol.samples, protocol.confirmationPairs].includes(differences.length)
		&& delta !== null && percent !== null
		&& Math.abs(delta) <= protocol.minimumMs && Math.abs(percent) > protocol.minimumPercent
		&& differences.every((difference) => Math.sign(difference) === Math.sign(delta))) {
		stats.unanimousPairs = differences.length;
	}
	return stats;
}

export function screenDirection({ base, candidate }: Samples, protocol: Protocol): 0 | 1 | -1 {
	for (const direction of [1, -1] as const) {
		const hits = candidate.filter((value, i) => isBeyondThreshold(base[i], value, direction, protocol)).length;
		if (hits >= Math.ceil(base.length * 0.75)) return direction;
	}
	return 0;
}

export function confirmChanges(results: MeasurementResult[], protocol: Protocol) {
	const compared = results.filter(({ status }) => status === 'compared');
	const tested = [];
	for (const row of compared) {
		const { confirmation } = row;
		if (!confirmation) continue;
		const { samples, direction, first } = confirmation;
		const pairs = samples.base.length;
		const byOrder = { base: { hits: 0, pairs: 0 }, candidate: { hits: 0, pairs: 0 } };
		for (const [i, revision] of first.entries()) {
			const group = byOrder[revision];
			group.pairs++;
			if (isBeyondThreshold(samples.base[i], samples.candidate[i], direction, protocol)) group.hits++;
		}
		confirmation.byOrder = byOrder;
		confirmation.hits = byOrder.base.hits + byOrder.candidate.hits;
		confirmation.probability = signProbability(pairs, confirmation.hits);
		tested.push({ confirmation, probability: confirmation.probability });
		const hasAgreementInBothOrders = Object.values(byOrder).every(({ hits, pairs: total }) =>
			total > 0 && hits >= Math.ceil(total * protocol.minimumConfirmationPercent / 100));
		if (pairs === protocol.confirmationPairs && samples.candidate.length === pairs
			&& first.length === pairs && Math.abs(byOrder.base.pairs - byOrder.candidate.pairs) <= 1
			&& hasAgreementInBothOrders) {
			row.verdict = direction > 0 ? 'slower' : 'faster';
		} else {
			delete row.verdict;
		}
	}
	tested.sort((a, b) => a.probability - b.probability);
	let adjusted = 0;
	for (const [index, { confirmation, probability }] of tested.entries()) {
		// Holm includes every compared workload. Unscreened rows have p = 1.
		adjusted = Math.min(1, Math.max(adjusted, probability * (compared.length - index)));
		confirmation.adjustedProbability = adjusted;
	}
}
