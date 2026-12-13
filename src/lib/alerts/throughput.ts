export type ThroughputSample = { value: string | number; observedAt: Date | string };

export type ThroughputRegression = {
  baselineBytesPerSecond: number;
  latestBytesPerSecond: number;
  dropPercent: number;
  baselineIntervals: number;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function detectThroughputRegression(
  samples: ThroughputSample[],
  thresholdPercent: number,
): ThroughputRegression | null {
  const ordered = [...samples].sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());
  const rates: number[] = [];
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = Number(ordered[index - 1].value);
    const current = Number(ordered[index].value);
    const elapsed = (new Date(ordered[index].observedAt).getTime() - new Date(ordered[index - 1].observedAt).getTime()) / 1000;
    const delta = current - previous;
    if (!Number.isFinite(previous) || !Number.isFinite(current) || !Number.isFinite(elapsed) || elapsed <= 0 || delta < 0) continue;
    const rate = delta / elapsed;
    if (Number.isFinite(rate)) rates.push(rate);
  }
  if (rates.length < 4) return null;
  const baseline = median(rates.slice(0, -1));
  const latest = rates[rates.length - 1];
  if (!(baseline > 0)) return null;
  const dropPercent = (1 - latest / baseline) * 100;
  if (!Number.isFinite(dropPercent) || dropPercent < thresholdPercent) return null;
  return {
    baselineBytesPerSecond: baseline,
    latestBytesPerSecond: latest,
    dropPercent,
    baselineIntervals: rates.length - 1,
  };
}
