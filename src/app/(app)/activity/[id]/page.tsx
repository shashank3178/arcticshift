'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Activity, Database, HardDrive, RefreshCw, AlertTriangle } from 'lucide-react';

type Metrics = { bytesSynced: string | number | null; rowsSynced: string | number | null; durationSeconds: number | null; startedAt: string | null };
type ExecutionHistory = { attempts?: Array<{ attemptNumber: number; status: string; startedAt: string | null; finishedAt: string | null; bytesSynced: string | null; rowsSynced: string | null; errorSummary: string | null }>; observations?: Array<{ metricKey: string; numericValue: string | null; observedAt: string; unit: string | null; sourceKind: string }>; streamMetrics?: Array<{ attemptNumber: number | null; streamName: string; namespace: string | null; metricKey: string; numericValue: string | null; unit: string | null; observedAt: string }> };
type Payload = { job?: any; metrics?: Metrics; origin?: string; warning?: string; sampledAt?: string | null; metricQuality?: Record<string, string>; streams?: Array<{ name: string; namespace: string | null; syncMode: string | null }> };

function formatBytes(value: number | string | null | undefined) {
  if (value == null) return 'Not reported';
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    let amount = BigInt(value);
    if (amount === 0n) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let index = 0;
    while (amount >= 1024n && index < units.length - 1) { amount /= 1024n; index += 1; }
    return amount.toString() + (index ? ' ' + units[index] : ' B');
  }
  const number = Number(value);
  if (!Number.isFinite(number)) return 'Not reported';
  if (number === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const index = Math.min(Math.floor(Math.log(number) / Math.log(1024)), units.length - 1);
  return (number / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2) + ' ' + units[index];
}
function formatNumber(value: number | string | null | undefined) {
  if (value == null) return 'Not reported';
  if (typeof value === 'string' && /^\d+$/.test(value)) return new Intl.NumberFormat().format(BigInt(value));
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat().format(Math.round(number)) : 'Not reported';
}
function formatDuration(value: number | null | undefined) {
  if (value == null) return 'Not reported';
  const seconds = Math.max(0, Math.floor(value));
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return h ? h + 'h ' + m + 'm ' + s + 's' : m ? m + 'm ' + s + 's' : s + 's';
}
function StatusRing({ state, label, size = 40 }: { state: 'active' | 'complete' | 'stopped' | 'idle'; label: string; size?: number }) {
  const circumference = 100.53;
  const offset = state === 'complete' ? 0 : state === 'active' ? 68 : circumference;
  const stroke = state === 'complete' ? '#16a34a' : state === 'stopped' ? '#dc2626' : state === 'active' ? 'var(--accent)' : 'var(--line)';
  return <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={label} className={state === 'active' ? 'motion-safe:animate-spin shrink-0' : 'shrink-0'}>
    <circle cx="20" cy="20" r="16" fill="none" stroke="var(--line)" strokeWidth="4"/>
    <circle cx="20" cy="20" r="16" fill="none" stroke={stroke} strokeWidth="4" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 20 20)"/>
  </svg>;
}

export default function JobMonitorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [payload, setPayload] = useState<Payload>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [executionHistory, setExecutionHistory] = useState<ExecutionHistory>({});
  const [retrying, setRetrying] = useState(false);

  const poll = useCallback(async () => {
    try {
      const response = await fetch('/api/jobs/' + encodeURIComponent(id), { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Unable to fetch migration metrics');
      setPayload(result);
      setError(result.warning ?? '');
      const historyResponse = await fetch('/api/jobs/' + encodeURIComponent(id) + '/metrics?limit=250', { cache: 'no-store' });
      if (historyResponse.ok) setExecutionHistory(await historyResponse.json());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Live metrics unavailable');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void poll();
    const timer = window.setInterval(() => {
      if (!['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(String(payload.job?.status))) void poll();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [poll, payload.job?.status]);

  const retryMigration = useCallback(async () => {
    if (retrying) return;
    setRetrying(true);
    setError('');
    try {
      const response = await fetch('/api/jobs/' + encodeURIComponent(id) + '/retry', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not retry migration.');
      router.push('/activity/' + encodeURIComponent(result.job.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry migration.');
    } finally {
      setRetrying(false);
    }
  }, [id, retrying, router]);

  const metrics = payload.metrics;
  const status = String(payload.job?.status ?? 'PENDING');
  const duration = metrics?.durationSeconds ?? (metrics?.startedAt ? Math.max(0, (Date.now() - new Date(metrics.startedAt).getTime()) / 1000) : null);
  const terminal = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(status);
  const statusLabel = status.toLowerCase().replaceAll('_', ' ');
  const latestMetric = (key: string) => {
    const values = (executionHistory.observations ?? []).filter(item => item.metricKey === key).sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    return values[values.length - 1]?.numericValue ?? null;
  };

  return <main className="max-w-6xl space-y-6">
    <Link href="/activity" className="btn"><ArrowLeft size={14}/> Back to activity</Link>
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><div className="text-xs muted font-semibold">WORKSPACE / ACTIVITY / LIVE MONITOR</div><h1 className="text-2xl font-bold mt-1">Migration monitor</h1><p className="text-sm muted mt-1">{payload.job?.pipeline?.name ?? 'Data sync'} · Job {payload.job?.externalJobId ?? id}</p></div>
      <div className="flex items-center gap-2 text-xs rounded-full border px-3 py-2"><span className={'inline-block w-2 h-2 rounded-full ' + (terminal ? 'bg-slate-400' : 'bg-emerald-500 animate-pulse')}/><span className="capitalize font-semibold">{statusLabel}</span><span className="muted">· {loading ? 'Connecting' : '3s refresh'}</span><button className="ml-1" title="Refresh now" onClick={() => void poll()}><RefreshCw size={13}/></button>{['FAILED', 'INCOMPLETE'].includes(status) && <button className="btn ml-2" disabled={retrying} onClick={() => void retryMigration()}>{retrying ? 'Starting retry…' : 'Retry migration'}</button>}</div>
    </div>

    {error && <div className="surface p-3 text-sm flex gap-2 items-start"><AlertTriangle size={15}/><span>{error} {payload.origin === 'local_snapshot' ? 'Showing the last persisted state; live metrics are unavailable.' : ''}</span></div>}

    <section className="surface p-5 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div><h2 className="font-semibold">Execution status</h2><p className="text-xs muted mt-1">Live job state from the connected provider. No estimated completion percentage is displayed.</p></div>
        <StatusRing state={status === 'SUCCEEDED' ? 'complete' : terminal ? 'stopped' : status === 'RUNNING' ? 'active' : 'idle'} label={statusLabel} size={52}/>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs muted"><span>{status === 'SUCCEEDED' ? 'Provider confirmed successful completion.' : terminal ? 'Provider reported that this job stopped.' : status === 'RUNNING' ? 'Migration is running. The indicator reflects job activity, not a calculated percentage.' : 'Waiting for the provider to start the migration.'}</span><span>{formatDuration(duration)} elapsed</span></div>
      {status === 'RUNNING' && <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg)' }} role="progressbar" aria-label="Migration is running; completion percentage is not available"><div className="migration-progress-indicator h-full w-1/3 rounded-full" style={{ background: 'var(--accent)' }}/></div>}
    </section>

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Database size={14}/> Records reported</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatNumber(metrics?.rowsSynced)}</div><div className="text-xs muted mt-1">Provider job-level counter</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><HardDrive size={14}/> Bytes reported</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatBytes(metrics?.bytesSynced)}</div><div className="text-xs muted mt-1">Airbyte-observed transfer volume</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Activity size={14}/> Duration</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatDuration(duration)}</div><div className="text-xs muted mt-1">Provider runtime or elapsed time</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><RefreshCw size={14}/> Last provider update</div><div className="text-sm font-semibold mt-2 tabular-nums">{payload.sampledAt ? new Date(payload.sampledAt).toLocaleString() : 'Not reported'}</div><div className="text-xs muted mt-1">Most recent saved job sample</div></div>
    </section>

    <section className="surface p-5 space-y-3">
      <div><h2 className="font-semibold">Final sync summary</h2><p className="text-xs muted mt-1">Extracted and committed totals are shown when Airbyte supplies them in a sync notification. They may only become available after the run finishes.</p></div>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <div><div className="text-[11px] muted">Records extracted</div><div className="font-semibold mt-1">{formatNumber(latestMetric('records_emitted'))}</div></div>
        <div><div className="text-[11px] muted">Records committed</div><div className="font-semibold mt-1">{formatNumber(latestMetric('records_committed'))}</div></div>
        <div><div className="text-[11px] muted">Bytes emitted</div><div className="font-semibold mt-1">{formatBytes(latestMetric('bytes_emitted'))}</div></div>
        <div><div className="text-[11px] muted">Bytes committed</div><div className="font-semibold mt-1">{formatBytes(latestMetric('bytes_committed'))}</div></div>
      </div>
    </section>

    <section className="surface p-5 space-y-2"><h2 className="font-semibold">Job details</h2><div className="grid gap-3 sm:grid-cols-2 text-sm">
      <div><span className="muted">Provider job ID</span><p className="font-mono text-xs mt-1 break-all">{payload.job?.externalJobId ?? id}</p></div>
      <div><span className="muted">Last sample received</span><p className="mt-1">{payload.sampledAt ? new Date(payload.sampledAt).toLocaleTimeString() : 'No sample yet'}</p></div>
      <div><span className="muted">Started</span><p className="mt-1">{metrics?.startedAt ? new Date(metrics.startedAt).toLocaleString() : 'Not reported'}</p></div>
      <div><span className="muted">Metric source</span><p className="mt-1">{payload.origin ?? 'Waiting for provider'}</p></div>
      <div><span className="muted">Records metric quality</span><p className="mt-1">{payload.metricQuality?.rowsSynced ?? 'Previously persisted / unknown'}</p></div>
      <div><span className="muted">Bytes metric quality</span><p className="mt-1">{payload.metricQuality?.bytesSynced ?? 'Previously persisted / unknown'}</p></div>
    </div></section>

    <section className="grid gap-4 lg:grid-cols-2">
      {executionHistory.attempts?.length ? <div className="surface p-5 space-y-3">
        <div><h2 className="font-semibold">Execution attempts</h2><p className="text-xs muted mt-1">Only attempt details actually returned by the provider are shown.</p></div>
        {executionHistory.attempts.map(attempt => <div key={attempt.attemptNumber} className="rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--line)' }}>
          <div className="flex justify-between gap-2"><strong>Attempt {attempt.attemptNumber}</strong><span className="capitalize">{attempt.status.toLowerCase()}</span></div>
          <p className="text-xs muted mt-1">{attempt.startedAt ? new Date(attempt.startedAt).toLocaleString() : 'Start not reported'}{attempt.finishedAt ? ' – ' + new Date(attempt.finishedAt).toLocaleString() : ''}</p>
          <p className="text-xs mt-2">Records: {formatNumber(attempt.rowsSynced)} · Bytes: {formatBytes(attempt.bytesSynced)}</p>
          {attempt.errorSummary && <p className="text-xs mt-2 text-red-500">{attempt.errorSummary}</p>}
        </div>)}
      </div> : null}
      <div className="surface p-5 space-y-3 lg:col-span-2">
        <div><h2 className="font-semibold">Table-level migration activity</h2><p className="text-xs muted mt-1">Per-table rows fetched, rows committed, bytes committed and Airbyte stream estimates are persisted from provider observations. The page polls every 3 seconds; telemetry age below reflects when the provider observation was emitted, not the polling interval. Missing values remain explicitly unavailable; job-wide totals are not copied into individual tables. Reading and writing are shown only when successive counters increase. Airbyte Cloud's public job API does not guarantee per-table counters; ArcticShift does not use the deprecated Configuration API or copy job totals into individual tables.</p></div>
        {payload.streams?.length ? <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left muted"><th className="py-2">Table / stream</th><th className="py-2">Sync mode</th><th className="py-2 text-right">Estimated rows</th><th className="py-2">Progress</th><th className="py-2">Activity</th><th className="py-2 text-right">Rows fetched</th><th className="py-2 text-right">Rows committed</th><th className="py-2 text-right">Bytes read</th><th className="py-2 text-right">Bytes committed</th><th className="py-2">Last update</th></tr></thead><tbody>{payload.streams.map(stream => {
          const samples = executionHistory.streamMetrics ?? [];
          const matching = samples.filter(item => item.streamName === stream.name && (item.namespace ?? '') === (stream.namespace ?? ''));
          const ordered = (key: string) => matching.filter(item => item.metricKey === key).sort((a, b) => a.observedAt.localeCompare(b.observedAt));
          const latest = (key: string) => ordered(key)[ordered(key).length - 1]?.numericValue ?? null;
          const advanced = (key: string) => {
            const values = ordered(key);
            if (values.length < 2) return false;
            const latestObservation = values[values.length - 1];
            if (Date.now() - new Date(latestObservation.observedAt).getTime() > 90_000) return false;
            try { return BigInt(latestObservation.numericValue ?? '0') > BigInt(values[values.length - 2].numericValue ?? '0'); }
            catch { return false; }
          };
          const fetched = latest('records_emitted'), committed = latest('records_committed');
          const estimatedRows = latest('estimated_rows');
          const progressPercent = estimatedRows != null && fetched != null && Number(estimatedRows) > 0
            ? Math.min(100, Math.round((Number(fetched) / Number(estimatedRows)) * 100))
            : null;
          const bytesRead = latest('bytes_emitted'), bytesWritten = latest('bytes_committed');
          const reading = advanced('records_emitted') || advanced('bytes_emitted');
          const writing = advanced('records_committed') || advanced('bytes_committed');
          const hasStats = matching.length > 0;
          const activity = writing ? 'Writing to destination' : reading ? 'Fetching from source' : hasStats ? 'Waiting for next update' : 'Table telemetry unavailable';
          const state = status === 'SUCCEEDED' ? 'Completed' : status === 'FAILED' || status === 'INCOMPLETE' ? 'Job failed' : status === 'CANCELLED' ? 'Stopped' : status === 'PENDING' || status === 'QUEUED' ? 'Pending' : activity;
          const lastUpdate = matching.reduce<string | null>((latestAt, item) => !latestAt || item.observedAt > latestAt ? item.observedAt : latestAt, null);
          const ringState = status === 'SUCCEEDED' ? 'complete' : status === 'FAILED' || status === 'INCOMPLETE' || status === 'CANCELLED' ? 'stopped' : reading || writing ? 'active' : 'idle';
          return <tr key={stream.name + ':' + (stream.namespace ?? '')} className="border-t" style={{ borderColor: 'var(--line)' }}>
            <td className="py-2"><div className="font-medium">{stream.name}</div><div className="muted">{stream.namespace ?? 'Default namespace'}</div></td>
            <td className="py-2 capitalize">{(stream.syncMode ?? '—').replaceAll('_', ' ')}</td>
            <td className="py-2 text-right tabular-nums">{formatNumber(estimatedRows)}</td>
            <td className="py-2"><div className="flex items-center gap-2"><StatusRing state={ringState} label={state} size={34}/><span className="tabular-nums">{progressPercent == null ? '—' : progressPercent + '%'}</span></div></td>
            <td className="py-2"><div className={"inline-flex items-center gap-1 " + (reading || writing ? 'text-emerald-600 font-semibold' : 'muted')}>{(reading || writing) && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"/>}{activity}</div><div className="muted mt-1">{state}</div></td>
            <td className="py-2 text-right tabular-nums">{formatNumber(fetched)}</td>
            <td className="py-2 text-right tabular-nums">{formatNumber(committed)}</td>
            <td className="py-2 text-right tabular-nums">{formatBytes(bytesRead)}</td>
            <td className="py-2 text-right tabular-nums">{formatBytes(bytesWritten)}</td>
            <td className="py-2 muted">{lastUpdate ? <><div>{new Date(lastUpdate).toLocaleTimeString()}</div><div className="text-[10px]">{Math.max(0, Math.floor((Date.now() - new Date(lastUpdate).getTime()) / 1000))}s telemetry age</div></> : 'Not reported'}</td>
          </tr>;
        })}</tbody></table></div> : <p className="text-sm muted">No configured stream catalog was saved with this pipeline. Rediscover and save the pipeline to display its selected tables.</p>}
        {!executionHistory.streamMetrics?.length && <p className="text-xs muted">The selected tables are listed, but this provider has not returned per-table counters. Their progress is unavailable—not zero—and no job-level totals are copied into them.</p>}
      </div>
    </section>
  </main>;
}
