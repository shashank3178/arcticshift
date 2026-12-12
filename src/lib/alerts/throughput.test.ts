import { describe, expect, it } from 'vitest';
import { detectThroughputRegression } from './throughput';

describe('detectThroughputRegression', () => {
  it('waits for enough valid provider observations', () => {
    expect(detectThroughputRegression([
      { value: '0', observedAt: '2026-01-01T00:00:00Z' },
      { value: '100', observedAt: '2026-01-01T00:00:10Z' },
      { value: '200', observedAt: '2026-01-01T00:00:20Z' },
      { value: '300', observedAt: '2026-01-01T00:00:30Z' },
    ], 50)).toBeNull();
  });

  it('detects a material drop against the median of prior intervals', () => {
    const result = detectThroughputRegression([
      { value: '0', observedAt: '2026-01-01T00:00:00Z' },
      { value: '1000', observedAt: '2026-01-01T00:00:10Z' },
      { value: '2000', observedAt: '2026-01-01T00:00:20Z' },
      { value: '3000', observedAt: '2026-01-01T00:00:30Z' },
      { value: '3100', observedAt: '2026-01-01T00:00:40Z' },
    ], 50);
    expect(result?.dropPercent).toBe(90);
    expect(result?.baselineBytesPerSecond).toBe(100);
    expect(result?.latestBytesPerSecond).toBe(10);
  });

  it('does not flag counter resets, invalid intervals or non-regressions', () => {
    expect(detectThroughputRegression([
      { value: '0', observedAt: '2026-01-01T00:00:00Z' },
      { value: '1000', observedAt: '2026-01-01T00:00:10Z' },
      { value: '500', observedAt: '2026-01-01T00:00:20Z' },
      { value: '1500', observedAt: '2026-01-01T00:00:30Z' },
      { value: '2500', observedAt: '2026-01-01T00:00:40Z' },
      { value: '3500', observedAt: '2026-01-01T00:00:50Z' },
    ], 50)).toBeNull();
  });
});
