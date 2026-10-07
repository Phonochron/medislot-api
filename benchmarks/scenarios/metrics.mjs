export function summarize(latencies, statuses, seconds) {
  const ordered = [...latencies].sort((a, b) => a - b);
  const quantile = (fraction) =>
    ordered.length ? ordered[Math.ceil(ordered.length * fraction) - 1] : null;
  const requests = Object.values(statuses).reduce(
    (sum, value) => sum + value,
    0,
  );
  const errors = Object.entries(statuses)
    .filter(([status]) => Number(status) < 200 || Number(status) >= 300)
    .reduce((sum, [, value]) => sum + value, 0);
  return {
    requests,
    throughputPerSecond: requests / seconds,
    errorRate: requests ? errors / requests : 0,
    statuses,
    p50Ms: quantile(0.5),
    p95Ms: quantile(0.95),
    p99Ms: quantile(0.99),
    maxMs: ordered.at(-1) ?? null,
  };
}
