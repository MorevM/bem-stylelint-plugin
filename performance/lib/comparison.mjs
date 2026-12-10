function median(values) {
	if (!values.length) return null;
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}

function statistics(values) {
	return values.length ? { median: median(values), min: Math.min(...values), max: Math.max(...values) } : null;
}

function isBeyondThreshold(base, candidate, direction, protocol) {
	return direction * (candidate - base) > Math.max(protocol.minimumMs, base * protocol.minimumPercent / 100);
}

function signProbability(pairs, hits) {
	let combinations = 1;
	let tail = 1;
	for (let k = 1; k <= pairs - hits; k++) {
		combinations *= (pairs - k + 1) / k;
		tail += combinations;
	}
	return tail / 2 ** pairs;
}

export function pairedStatistics(samples, status, protocol) {
	const { base, candidate } = samples;
	const isPaired = status === 'compared' && base.length > 0 && base.length === candidate.length;
	const differences = isPaired ? candidate.map((value, i) => value - base[i]) : [];
	const percentages = isPaired && base.every((value) => value > 0)
		? differences.map((delta, i) => delta / base[i] * 100)
		: [];
	const stats = {
		base: statistics(base), candidate: statistics(candidate),
		delta: median(differences), percent: median(percentages),
	};
	if ([protocol.samples, protocol.confirmationPairs].includes(differences.length)
		&& Math.abs(stats.delta) <= protocol.minimumMs && Math.abs(stats.percent) > protocol.minimumPercent
		&& differences.every((delta) => Math.sign(delta) === Math.sign(stats.delta))) {
		stats.unanimousPairs = differences.length;
	}
	return stats;
}

export function screenDirection({ base, candidate }, protocol) {
	for (const direction of [1, -1]) {
		const hits = candidate.filter((value, i) => isBeyondThreshold(base[i], value, direction, protocol)).length;
		if (hits >= Math.ceil(base.length * 0.75)) return direction;
	}
	return 0;
}

export function confirmChanges(results, protocol) {
	const compared = results.filter(({ status }) => status === 'compared');
	const tested = compared.filter(({ confirmation }) => confirmation);
	for (const row of tested) {
		const { confirmation } = row;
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
		const passesBothOrders = Object.values(byOrder).every(({ hits, pairs: total }) =>
			total > 0 && hits >= Math.ceil(total * protocol.minimumConfirmationPercent / 100));
		if (pairs === protocol.confirmationPairs && samples.candidate.length === pairs
			&& first.length === pairs && Math.abs(byOrder.base.pairs - byOrder.candidate.pairs) <= 1
			&& passesBothOrders) {
			row.verdict = direction > 0 ? 'slower' : 'faster';
		} else {
			delete row.verdict;
		}
	}
	tested.sort((a, b) => a.confirmation.probability - b.confirmation.probability);
	let adjusted = 0;
	for (const [index, row] of tested.entries()) {
		const { confirmation } = row;
		// Holm includes every compared workload. Unscreened rows have p = 1.
		adjusted = Math.min(1, Math.max(adjusted, confirmation.probability * (compared.length - index)));
		confirmation.adjustedProbability = adjusted;
	}
}
