import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './metrics.mjs';
test('nearest-rank percentiles and non-2xx error rate', () => {
  const result = summarize(
    Array.from({ length: 20 }, (_, index) => index + 1),
    { 200: 19, 409: 1 },
    2,
  );
  assert.equal(result.p95Ms, 19);
  assert.equal(result.p99Ms, 20);
  assert.equal(result.throughputPerSecond, 10);
  assert.equal(result.errorRate, 0.05);
  assert.equal(summarize([], {}, 1).p95Ms, null);
});
