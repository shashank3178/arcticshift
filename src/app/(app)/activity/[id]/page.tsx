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
        <div><h2 className="font-semibold">Table-level migration progress</h2><p className="text-xs muted mt-1">Progress is calculated only when Airbyte provides both an estimated row count and an observed fetched-row count for a stream. Otherwise, the bar remains indeterminate while the job is running; no table-level counters or timestamps are invented.</p></div>
        {payload.streams?.length ? <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left muted"><th className="py-2">Table / stream</th><th className="py-2">Sync mode</th><th className="py-2 text-right">Estimated rows</th><th className="py-2">Progress</th><th className="py-2">Status</th></tr></thead><tbody>{payload.streams.map(stream => {
          const matching = (executionHistory.streamMetrics ?? []).filter(item => item.streamName === stream.name && (item.namespace ?? '') === (stream.namespace ?? ''));
          const latest = (key: string) => matching.filter(item => item.metricKey === key).sort((a, b) => b.observedAt.localeCompare(a.observedAt))[0]?.numericValue ?? null;
          const estimatedRows = latest('estimated_rows');
          const fetchedRows = latest('records_emitted');
          const canCalculate = estimatedRows != null && fetchedRows != null && Number.isFinite(Number(estimatedRows)) && Number(estimatedRows) > 0 && Number.isFinite(Number(fetchedRows));
          const progressPercent = canCalculate ? Math.min(100, Math.round((Number(fetchedRows) / Number(estimatedRows)) * 100)) : null;
          const completed = status === 'SUCCEEDED';
          const running = status === 'RUNNING';
          const failed = status === 'FAILED' || status === 'INCOMPLETE';
          const progressWidth = completed ? 100 : progressPercent ?? 0;
          const stateLabel = completed ? 'Completed' : failed ? 'Failed' : status === 'CANCELLED' ? 'Cancelled' : status === 'PENDING' || status === 'QUEUED' ? 'Pending' : running ? 'Running' : statusLabel;
          return <tr key={stream.name + ':' + (stream.namespace ?? '')} className="border-t" style={{ borderColor: 'var(--line)' }}>
            <td className="py-3"><div className="font-medium">{stream.name}</div><div className="muted">{stream.namespace ?? 'Default namespace'}</div></td>
            <td className="py-3 capitalize">{(stream.syncMode ?? '—').replaceAll('_', ' ')}</td>
            <td className="py-3 text-right tabular-nums">{formatNumber(estimatedRows)}</td>
            <td className="py-3 min-w-44"><div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--bg)' }} role="progressbar" aria-label={stream.name + ' migration progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent ?? (completed ? 100 : undefined)}><div className={progressPercent == null && running && !completed ? 'migration-progress-indicator h-full w-1/3 rounded-full' : 'h-full rounded-full'} style={{ width: progressPercent == null ? completed ? '100%' : running ? undefined : '0%' : progressWidth + '%', background: 'var(--accent)' }}/></div><span className="tabular-nums w-9 text-right">{completed ? '100%' : progressPercent == null ? '—' : progressPercent + '%'}</span></div></td>
            <td className="py-3"><span className="badge">{stateLabel}</span></td>
          </tr>;
        })}</tbody></table></div> : <p className="text-sm muted">No configured stream catalog was saved with this pipeline. Rediscover and save the pipeline to display its selected tables.</p>}
        {!executionHistory.streamMetrics?.some(item => item.metricKey === 'estimated_rows' || item.metricKey === 'records_emitted') && <p className="text-xs muted">Per-table estimate or fetched-row observations have not been returned by this provider. Progress percentages will appear only when the required observations are available.</p>}
      </div>
    </section>
  </main>;
}
