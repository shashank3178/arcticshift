import { describe, expect, it } from 'vitest';
import { DataServiceApiError } from '@/lib/data-service/client';
import { isDefiniteSubmissionRejection } from './submit-sync';

describe('sync submission outcome classification', () => {
  it('treats explicit provider client errors as definite rejections', () => {
    expect(isDefiniteSubmissionRejection(new DataServiceApiError('invalid connection', 400, 'jobs'))).toBe(true);
    expect(isDefiniteSubmissionRejection(new DataServiceApiError('rate limited', 429, 'jobs'))).toBe(true);
  });

  it('treats provider timeouts and server errors as ambiguous', () => {
    expect(isDefiniteSubmissionRejection(new DataServiceApiError('request timeout', 408, 'jobs'))).toBe(false);
    expect(isDefiniteSubmissionRejection(new DataServiceApiError('provider unavailable', 503, 'jobs'))).toBe(false);
    expect(isDefiniteSubmissionRejection(new TypeError('fetch failed'))).toBe(false);
    expect(isDefiniteSubmissionRejection(new Error('aborted'))).toBe(false);
  });
});
