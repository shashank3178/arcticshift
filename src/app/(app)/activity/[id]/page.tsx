'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Activity, Database, HardDrive, Gauge, RefreshCw, AlertTriangle } from 'lucide-react';

type Metrics = { bytesSynced: string | number | null; rowsSynced: string | number | null; durationSeconds: number | null; startedAt: string | null };
type Sample = { at: number; bytes: bigint | null; rows: bigint | null };
type ApiSample = { at: string; bytes: string | number | null; rows: string | number | null };
type ExecutionHistory = { attempts?: Array<{ attemptNumber: number; status: string; startedAt: string | null; finishedAt: string | null; bytesSynced: string | null; rowsSynced: string | null; errorSummary: string | null }>; streamMetrics?: Array<{ attemptNumber: number | null; streamName: string; namespace: string | null; metricKey: string; numericValue: string | null; unit: string | null; observedAt: string }> };
type Payload = { job?: any; metrics?: Metrics; origin?: string; warning?: string; sampledAt?: string | null; samples?: ApiSample[]; metricQuality?: Record<string, string>; streams?: Array<{ name: string; namespace: string | null; syncMode: string | null }> };

function counter(value: string | number | null | undefined): bigint | null {
  if (value == null) return null;
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return null;
}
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
function rate(current: bigint | null, previous: bigint | null, seconds: number | null) {
  if (current == null || previous == null || seconds == null || seconds <= 0 || current < previous) return null;
  return Number(current - previous) / seconds;
}
function Sparkline({ values, label, suffix }: { values: number[]; label: string; suffix: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => {
    const x = values.length < 2 ? 0 : (index / (values.length - 1)) * 300;
    const y = 76 - (value / max) * 64;
    return x + ',' + y;
  }).join(' ');
  return <div className="space-y-2">
    <div className="flex items-center justify-between text-xs muted"><span>{label}</span><span>{values.length} measured intervals</span></div>
    {values.length > 0 ? <svg viewBox="0 0 300 84" role="img" aria-label={label + ' over time'} className="w-full h-24 overflow-visible">
      <path d="M0 76 H300 M0 44 H300 M0 12 H300" stroke="currentColor" opacity=".12" fill="none" strokeDasharray="3 4"/>
      {values.length > 1 && <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>}
      {values.length === 1 && <circle cx="0" cy={76 - (values[0] / max) * 64} r="3" fill="var(--accent)"/>}
    </svg> : <p className="text-sm muted py-8">Not enough provider samples to calculate this metric yet.</p>}
    <p className="text-[11px] muted">Scale: {suffix}</p>
  </div>;
}

export default function JobMonitorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [payload, setPayload] = useState<Payload>({});
  const [samples, setSamples] = useState<Sample[]>([]);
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
      const history = Array.isArray(result.samples) ? result.samples as ApiSample[] : [];
      setSamples(history.map(sample => ({
        at: new Date(sample.at).getTime(),
        bytes: counter(sample.bytes),
        rows: counter(sample.rows),
      })).filter(sample => Number.isFinite(sample.at)));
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
    }, 5000);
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
  const latest = samples[samples.length - 1], previous = samples[samples.length - 2];
  const sampleSeconds = latest && previous ? (latest.at - previous.at) / 1000 : null;
  const bytesPerSecond = rate(latest?.bytes ?? null, previous?.bytes ?? null, sampleSeconds);
  const rowsPerSecond = rate(latest?.rows ?? null, previous?.rows ?? null, sampleSeconds);
  const duration = metrics?.durationSeconds ?? (metrics?.startedAt ? Math.max(0, (Date.now() - new Date(metrics.startedAt).getTime()) / 1000) : null);
  const terminal = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(status);
  const statusLabel = status.toLowerCase().replaceAll('_', ' ');
  const byteSeries = useMemo(() => samples.slice(1).flatMap((sample, index) => {
    const value = rate(sample.bytes, samples[index].bytes, (sample.at - samples[index].at) / 1000);
    return value == null ? [] : [value];
  }), [samples]);
  const rowSeries = useMemo(() => samples.slice(1).flatMap((sample, index) => {
    const value = rate(sample.rows, samples[index].rows, (sample.at - samples[index].at) / 1000);
    return value == null ? [] : [value];
  }), [samples]);

  return <main className="max-w-6xl space-y-6">
    <Link href="/activity" className="btn"><ArrowLeft size={14}/> Back to activity</Link>
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><div className="text-xs muted font-semibold">WORKSPACE / ACTIVITY / LIVE MONITOR</div><h1 className="text-2xl font-bold mt-1">Migration monitor</h1><p className="text-sm muted mt-1">{payload.job?.pipeline?.name ?? 'Data sync'} · Job {payload.job?.externalJobId ?? id}</p></div>
      <div className="flex items-center gap-2 text-xs rounded-full border px-3 py-2"><span className={'inline-block w-2 h-2 rounded-full ' + (terminal ? 'bg-slate-400' : 'bg-emerald-500 animate-pulse')}/><span className="capitalize font-semibold">{statusLabel}</span><span className="muted">· {loading ? 'Connecting' : '5s refresh'}</span><button className="ml-1" title="Refresh now" onClick={() => void poll()}><RefreshCw size={13}/></button>{['FAILED', 'INCOMPLETE'].includes(status) && <button className="btn ml-2" disabled={retrying} onClick={() => void retryMigration()}>{retrying ? 'Starting retry…' : 'Retry migration'}</button>}</div>
    </div>

    {error && <div className="surface p-3 text-sm flex gap-2 items-start"><AlertTriangle size={15}/><span>{error} {payload.origin === 'local_snapshot' ? 'Showing the last persisted state; live metrics are unavailable.' : ''}</span></div>}

    <section className="surface p-5 space-y-2">
      <div className="flex justify-between gap-3 items-center"><div><h2 className="font-semibold">Execution status</h2><p className="text-xs muted mt-1">Progress percentage is withheld unless the provider supplies a trustworthy total.</p></div><span className="text-xs muted">{terminal ? 'Terminal state' : 'Active state'}</span></div>
      <div className="text-lg font-semibold capitalize">{statusLabel}</div>
      {!terminal && <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg)' }} role="progressbar" aria-label="Migration running; exact percentage not reported"><div className="h-full w-1/3 rounded-full animate-pulse" style={{ background: 'var(--accent)' }}/></div>}
      {terminal && <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg)' }}><div className="h-full rounded-full" style={{ width: status === 'SUCCEEDED' ? '100%' : '0%', background: status === 'SUCCEEDED' ? 'var(--accent)' : 'transparent' }}/></div>}
      <div className="flex flex-wrap justify-between gap-2 text-xs muted"><span>{status === 'SUCCEEDED' ? 'Provider confirmed successful completion.' : terminal ? 'Provider reported that this job stopped.' : 'Live job polling is active. Airbyte has not reported a reliable completion total, so progress is shown as indeterminate rather than an invented percentage.'}</span><span>{formatDuration(duration)} elapsed</span></div>
    </section>

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Database size={14}/> Records reported</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatNumber(metrics?.rowsSynced)}</div><div className="text-xs muted mt-1">{rowsPerSecond == null ? 'Rate unavailable' : formatNumber(rowsPerSecond) + ' records/sec'}</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><HardDrive size={14}/> Bytes reported</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatBytes(metrics?.bytesSynced)}</div><div className="text-xs muted mt-1">{bytesPerSecond == null ? 'Rate unavailable' : formatBytes(bytesPerSecond) + '/sec'}</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Gauge size={14}/> Throughput</div><div className="text-2xl font-bold mt-2 tabular-nums">{bytesPerSecond == null ? 'Not available' : formatBytes(bytesPerSecond) + '/s'}</div><div className="text-xs muted mt-1">Calculated from successive provider observations</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Activity size={14}/> Duration</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatDuration(duration)}</div><div className="text-xs muted mt-1">Provider job runtime or elapsed time</div></div>
    </section>

    <section className="grid gap-4 lg:grid-cols-2">
      <div className="surface p-5"><h2 className="font-semibold mb-4">Data throughput</h2><Sparkline values={byteSeries} label="Bytes transferred per second" suffix="bytes/sec"/></div>
      <div className="surface p-5"><h2 className="font-semibold mb-4">Records processed</h2><Sparkline values={rowSeries} label="Records per second" suffix="records/sec"/></div>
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
      <div className="surface p-5 space-y-3">
        <div><h2 className="font-semibold">Execution attempts</h2><p className="text-xs muted mt-1">Only attempts returned by the provider are listed. Retry runs are linked separately.</p></div>
        {executionHistory.attempts?.length ? executionHistory.attempts.map(attempt => <div key={attempt.attemptNumber} className="rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--line)' }}>
          <div className="flex justify-between gap-2"><strong>Attempt {attempt.attemptNumber}</strong><span className="capitalize">{attempt.status.toLowerCase()}</span></div>
          <p className="text-xs muted mt-1">{attempt.startedAt ? new Date(attempt.startedAt).toLocaleString() : 'Start not reported'}{attempt.finishedAt ? ' – ' + new Date(attempt.finishedAt).toLocaleString() : ''}</p>
          <p className="text-xs mt-2">Records: {formatNumber(attempt.rowsSynced)} · Bytes: {formatBytes(attempt.bytesSynced)}</p>
          {attempt.errorSummary && <p className="text-xs mt-2 text-red-500">{attempt.errorSummary}</p>}
        </div>) : <p className="text-sm muted">Attempt-level details are not reported by the connected provider response yet.</p>}
      </div>
      <div className="surface p-5 space-y-3 lg:col-span-2">
        <div><h2 className="font-semibold">Table-level migration progress</h2><p className="text-xs muted mt-1">Rows fetched and committed are provider attempt streamStats counters. Reading / writing labels are inferred only when successive per-stream counters increase. Missing counters remain unavailable; job-wide totals are never copied into individual tables.</p></div>
        {payload.streams?.length ? <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left muted"><th className="py-2">Table / stream</th><th className="py-2">Sync mode</th><th className="py-2">State</th><th className="py-2">Latest activity signal</th><th className="py-2 text-right">Rows fetched</th><th className="py-2 text-right">Rows committed</th><th className="py-2 text-right">Bytes committed</th></tr></thead><tbody>{payload.streams.map(stream => {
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
          const fetched = latest('records_emitted'), committed = latest('records_committed'), bytes = latest('bytes_committed');
          const reading = advanced('records_emitted');
          const writing = advanced('records_committed');
          const activity = writing ? 'Writing' : reading ? 'Reading' : committed != null && fetched != null ? 'Read + write reported' : committed != null ? 'Write counter reported' : fetched != null ? 'Read counter reported' : 'Awaiting provider stats';
          const state = status === 'SUCCEEDED' ? 'Completed' : status === 'FAILED' || status === 'INCOMPLETE' ? 'Failed' : status === 'CANCELLED' ? 'Cancelled' : status === 'PENDING' || status === 'QUEUED' ? 'Pending' : activity;
          return <tr key={stream.name + ':' + (stream.namespace ?? '')} className="border-t" style={{ borderColor: 'var(--line)' }}>
            <td className="py-2"><div className="font-medium">{stream.name}</div><div className="muted">{stream.namespace ?? 'Default namespace'}</div></td>
            <td className="py-2 capitalize">{(stream.syncMode ?? '—').replaceAll('_', ' ')}</td>
            <td className="py-2"><span className="badge">{state}</span></td>
            <td className="py-2"><span className={"inline-flex items-center gap-1 " + (reading || writing ? 'text-emerald-600 font-semibold' : 'muted')}>{(reading || writing) && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"/>}{activity}</span></td>
            <td className="py-2 text-right tabular-nums">{formatNumber(fetched)}</td>
            <td className="py-2 text-right tabular-nums">{formatNumber(committed)}</td>
            <td className="py-2 text-right tabular-nums">{formatBytes(bytes)}</td>
          </tr>;
        })}</tbody></table></div> : <p className="text-sm muted">No configured stream catalog was saved with this pipeline. Rediscover and save the pipeline to enable table-level progress tracking.</p>}
        {!executionHistory.streamMetrics?.length && <p className="text-xs muted">The configured tables are listed, but this Airbyte installation has not returned per-stream attempt counters yet. Their state is waiting for provider stats, not zero rows.</p>}
      </div>
    </section>
  </main>;
}
