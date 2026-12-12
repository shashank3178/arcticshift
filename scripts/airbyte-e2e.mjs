#!/usr/bin/env node
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const required = [
  'ARCTICSHIFT_BASE_URL',
  'ARCTICSHIFT_SESSION_COOKIE',
  'ARCTICSHIFT_SUCCESS_PIPELINE_ID',
  'ARCTICSHIFT_FAILURE_PIPELINE_ID',
  'ARCTICSHIFT_CANCEL_PIPELINE_ID',
  'ARCTICSHIFT_INSTALLATION_ID',
  'ARCTICSHIFT_WEBHOOK_SECRET',
  'ARCTICSHIFT_CRON_SECRET',
];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}
if (process.env.ARCTICSHIFT_E2E_ALLOW_DESTRUCTIVE !== 'true') {
  throw new Error('Set ARCTICSHIFT_E2E_ALLOW_DESTRUCTIVE=true only for a dedicated non-production test workspace. This suite starts, retries and cancels real migrations.');
}

const base = process.env.ARCTICSHIFT_BASE_URL.replace(/\/+$/, '');
const cookie = process.env.ARCTICSHIFT_SESSION_COOKIE;
const timeoutMs = Number(process.env.ARCTICSHIFT_E2E_TIMEOUT_MS ?? 45 * 60_000);
const intervalMs = Number(process.env.ARCTICSHIFT_E2E_POLL_INTERVAL_MS ?? 5_000);
const results = [];

async function request(path, { method = 'GET', body, headers = {}, webhook = false } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(webhook ? {} : { cookie }),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { raw: raw.slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(`${method} ${path} returned ${response.status}: ${JSON.stringify(data).slice(0, 600)}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return { status: response.status, data };
}

function jobIdFrom(data) {
  const id = data?.job?.id ?? data?.jobRun?.id ?? data?.id;
  assert.ok(id, `Expected local job ID in response: ${JSON.stringify(data)}`);
  return String(id);
}

async function start(pipelineId) {
  const response = await request(`/api/pipelines/${encodeURIComponent(pipelineId)}/run`, {
    method: 'POST',
    headers: { 'idempotency-key': randomUUID() },
  });
  return { id: jobIdFrom(response.data), submission: response.data.submission };
}

async function inspect(jobId) {
  const response = await request(`/api/jobs/${encodeURIComponent(jobId)}`);
  return response.data;
}

async function waitFor(jobId, expected) {
  const deadline = Date.now() + timeoutMs;
  let latest;
  while (Date.now() < deadline) {
    latest = await inspect(jobId);
    const status = String(latest?.job?.status ?? '').toUpperCase();
    if (expected.includes(status)) return latest;
    if (['FAILED', 'INCOMPLETE', 'CANCELLED', 'SUCCEEDED'].includes(status) && !expected.includes(status)) {
      throw new Error(`Job ${jobId} reached ${status}; expected ${expected.join(' or ')}.`);
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Timed out waiting for job ${jobId}; last status: ${latest?.job?.status ?? 'unknown'}.`);
}

async function worker() {
  return request('/api/internal/observability/worker', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.ARCTICSHIFT_CRON_SECRET}` },
  });
}

async function runCase(name, action) {
  const startedAt = new Date().toISOString();
  try {
    const details = await action();
    results.push({ name, status: 'passed', startedAt, details });
    console.log(`PASS ${name}`, details ?? '');
    return details;
  } catch (error) {
    results.push({ name, status: 'failed', startedAt, error: error.message });
    const failureReport = {
      suite: 'ArcticShift real Airbyte production acceptance',
      completedAt: new Date().toISOString(),
      baseUrl: base,
      results,
      totals: {
        passed: results.filter(item => item.status === 'passed').length,
        failed: results.filter(item => item.status === 'failed').length,
        skipped: results.filter(item => item.details?.skipped).length,
      },
    };
    await writeFile('arcticshift-acceptance-report.json', JSON.stringify(failureReport, null, 2) + '\n', { mode: 0o600 });
    console.error(`FAIL ${name}: ${error.message}`);
    throw error;
  }
}

let successfulJobId;
await runCase('successful migration and terminal reconciliation', async () => {
  const job = await start(process.env.ARCTICSHIFT_SUCCESS_PIPELINE_ID);
  successfulJobId = job.id;
  const details = await waitFor(job.id, ['SUCCEEDED']);
  assert.ok(details.job.finishedAt, 'Successful job must have a finish timestamp.');
  return { jobId: job.id, status: details.job.status, origin: details.origin };
});

let failedJobId;
await runCase('controlled failed migration', async () => {
  const job = await start(process.env.ARCTICSHIFT_FAILURE_PIPELINE_ID);
  failedJobId = job.id;
  const details = await waitFor(job.id, ['FAILED', 'INCOMPLETE']);
  assert.ok(details.job.errorSummary, 'Failed migration should retain a provider error summary.');
  return { jobId: job.id, status: details.job.status, errorSummaryPresent: true };
});

await runCase('retry lineage and idempotent retry replay', async () => {
  assert.ok(failedJobId, 'Failure scenario must run before retry.');
  const key = randomUUID();
  const first = await request(`/api/jobs/${encodeURIComponent(failedJobId)}/retry`, {
    method: 'POST',
    headers: { 'idempotency-key': key },
  });
  const retryId = jobIdFrom(first.data);
  const replay = await request(`/api/jobs/${encodeURIComponent(failedJobId)}/retry`, {
    method: 'POST',
    headers: { 'idempotency-key': key },
  });
  assert.equal(jobIdFrom(replay.data), retryId, 'Retry replay must return the same local job.');
  assert.equal(replay.data.reused, true, 'Retry replay must be marked reused.');
  return { originalJobId: failedJobId, retryJobId: retryId, replayReused: replay.data.reused };
});

await runCase('provider cancellation', async () => {
  const job = await start(process.env.ARCTICSHIFT_CANCEL_PIPELINE_ID);
  const cancel = await request(`/api/jobs/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' });
  assert.equal(cancel.status, 202);
  const details = await waitFor(job.id, ['CANCELLED']);
  return { jobId: job.id, status: details.job.status };
});

await runCase('webhook authentication, ingestion, deduplication and worker processing', async () => {
  assert.ok(successfulJobId, 'Successful migration must run before webhook check.');
  const details = await inspect(successfulJobId);
  const externalJobId = details.job.externalJobId;
  assert.ok(externalJobId, 'Successful job must have an Airbyte job ID.');
  const eventId = `arcticshift-e2e-${randomUUID()}`;
  const payload = {
    id: eventId,
    eventType: 'sync_succeeded',
    createdAt: new Date().toISOString(),
    data: {
      jobId: externalJobId,
      connectionId: process.env.ARCTICSHIFT_SUCCESS_CONNECTION_ID ?? undefined,
      success: true,
      bytesCommitted: details.metrics?.bytesSynced ?? undefined,
      recordsCommitted: details.metrics?.rowsSynced ?? undefined,
    },
  };
  const endpoint = `/api/webhooks/airbyte/${encodeURIComponent(process.env.ARCTICSHIFT_INSTALLATION_ID)}`;
  const headers = {
    'x-arcticshift-webhook-secret': process.env.ARCTICSHIFT_WEBHOOK_SECRET,
    'x-airbyte-event-id': eventId,
  };
  const first = await request(endpoint, { method: 'POST', body: payload, headers, webhook: true });
  assert.equal(first.status, 202);
  assert.equal(first.data.duplicate, false);
  const duplicate = await request(endpoint, { method: 'POST', body: payload, headers, webhook: true });
  assert.equal(duplicate.status, 202);
  assert.equal(duplicate.data.duplicate, true);
  const workerResult = await worker();
  return { eventId, accepted: true, duplicateDetected: true, worker: workerResult.data.events };
});

await runCase('persisted metric accuracy and provenance', async () => {
  const details = await inspect(successfulJobId);
  const history = await request(`/api/jobs/${encodeURIComponent(successfulJobId)}/metrics?limit=1000`);
  const observations = history.data.observations ?? [];
  const bytes = details.metrics?.bytesSynced;
  const rows = details.metrics?.rowsSynced;
  if (process.env.ARCTICSHIFT_EXPECTED_BYTES !== undefined) {
    assert.equal(String(bytes), process.env.ARCTICSHIFT_EXPECTED_BYTES, 'Provider byte count differs from the configured source-of-truth expectation.');
  }
  if (process.env.ARCTICSHIFT_EXPECTED_ROWS !== undefined) {
    assert.equal(String(rows), process.env.ARCTICSHIFT_EXPECTED_ROWS, 'Provider row count differs from the configured source-of-truth expectation.');
  }
  if (bytes !== null && bytes !== undefined) {
    assert.ok(observations.some(item => item.metricKey === 'bytes_synced' && item.numericValue === String(bytes)), 'Persisted byte observation must match the provider job detail.');
  }
  if (rows !== null && rows !== undefined) {
    assert.ok(observations.some(item => item.metricKey === 'rows_synced' && item.numericValue === String(rows)), 'Persisted row observation must match the provider job detail.');
  }
  return {
    bytesSynced: bytes ?? null,
    rowsSynced: rows ?? null,
    observedMetrics: observations.length,
    metricSourceKinds: [...new Set(observations.map(item => item.sourceKind))],
    attemptsReported: (history.data.attempts ?? []).length,
    streamMetricsReported: (history.data.streamMetrics ?? []).length,
  };
});

await runCase('deployment health and worker access controls', async () => {
  const health = await fetch(`${base}/api/health`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  assert.equal(health.status, 200, 'Deployment health endpoint must return HTTP 200.');
  const healthData = await health.json();
  assert.equal(healthData.status, 'ok');
  assert.equal(healthData.checks?.database, 'ok');
  const denied = await fetch(`${base}/api/internal/observability/worker`, { method: 'POST', signal: AbortSignal.timeout(15_000) });
  assert.equal(denied.status, 401, 'Worker endpoint must reject unauthenticated requests.');
  return { health: healthData.checks, unauthenticatedWorkerStatus: denied.status };
});

await runCase('scheduled recovery worker authorization and execution', async () => {
  const response = await worker();
  assert.equal(response.data.ok, true);
  return {
    events: response.data.events,
    submissions: response.data.submissions,
    reconciliation: response.data.reconciliation,
  };
});

await runCase('destination data verification', async () => {
  const verifyUrl = process.env.ARCTICSHIFT_DESTINATION_VERIFY_URL;
  if (!verifyUrl) {
    return { skipped: true, reason: 'No read-only destination verification endpoint configured.' };
  }
  const parsed = new URL(verifyUrl);
  assert.equal(parsed.protocol, 'https:', 'Destination verification endpoint must use HTTPS.');
  const response = await fetch(parsed, {
    headers: {
      accept: 'application/json',
      ...(process.env.ARCTICSHIFT_DESTINATION_VERIFY_TOKEN
        ? { authorization: `Bearer ${process.env.ARCTICSHIFT_DESTINATION_VERIFY_TOKEN}` }
        : {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, 200, 'Destination verification endpoint must return HTTP 200.');
  const data = await response.json();
  assert.ok(data && typeof data === 'object', 'Destination verifier must return a JSON object.');
  const rowCount = data.rowCount ?? data.rows ?? data.count;
  assert.ok(rowCount !== undefined && rowCount !== null, 'Destination verifier must return rowCount, rows, or count.');
  assert.ok(Number.isFinite(Number(rowCount)) && Number(rowCount) >= 0, 'Destination row count must be a non-negative number.');
  if (process.env.ARCTICSHIFT_EXPECTED_DESTINATION_ROWS !== undefined) {
    assert.equal(String(rowCount), process.env.ARCTICSHIFT_EXPECTED_DESTINATION_ROWS,
      'Destination row count differs from the independently configured expected count.');
  } else {
    assert.ok(Number(rowCount) > 0, 'Destination verification returned zero rows; configure an exact expected count if zero is intentional.');
  }
  return { verified: true, rowCount: String(rowCount), verifier: parsed.origin };
});

const summary = {
  suite: 'ArcticShift real Airbyte production acceptance',
  completedAt: new Date().toISOString(),
  baseUrl: base,
  results,
  totals: {
    passed: results.filter(item => item.status === 'passed').length,
    failed: results.filter(item => item.status === 'failed').length,
    skipped: results.filter(item => item.details?.skipped).length,
  },
};
const report = JSON.stringify(summary, null, 2);
console.log(report);
await writeFile('arcticshift-acceptance-report.json', `${report}\n`, { mode: 0o600 });
