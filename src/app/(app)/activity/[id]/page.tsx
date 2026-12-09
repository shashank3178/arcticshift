'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Activity, Database, HardDrive, Gauge, RefreshCw, AlertTriangle } from 'lucide-react';

type Metrics = { bytesSynced: number | null; rowsSynced: number | null; durationSeconds: number | null; startedAt: string | null };
type Sample = { at: number; bytes: number; rows: number };
type ApiSample = { at: string; bytes: number | null; rows: number | null };
type Payload = { job?: any; metrics?: Metrics; origin?: string; warning?: string; sampledAt?: string; samples?: ApiSample[] };

function formatBytes(value: number | null | undefined) {
  if (value == null) return '—';
  if (value === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return (value / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2) + ' ' + units[index];
}
function formatNumber(value: number | null | undefined) {
  return value == null ? '—' : new Intl.NumberFormat().format(Math.round(value));
}
function formatDuration(value: number | null | undefined) {
  if (value == null) return '—';
  const seconds = Math.max(0, Math.floor(value));
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return h ? h + 'h ' + m + 'm ' + s + 's' : m ? m + 'm ' + s + 's' : s + 's';
}
function Sparkline({ values, label, suffix }: { values: number[]; label: string; suffix: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => {
    const x = values.length < 2 ? 0 : (index / (values.length - 1)) * 300;
    const y = 76 - (value / max) * 64;
    return x + ',' + y;
  }).join(' ');
  return <div className="space-y-2">
    <div className="flex items-center justify-between text-xs muted"><span>{label}</span><span>{values.length} samples</span></div>
    <svg viewBox="0 0 300 84" role="img" aria-label={label + ' over time'} className="w-full h-24 overflow-visible">
      <path d="M0 76 H300 M0 44 H300 M0 12 H300" stroke="currentColor" opacity=".12" fill="none" strokeDasharray="3 4"/>
      {values.length > 1 && <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>}
      {values.length === 1 && <circle cx="0" cy={76 - (values[0] / max) * 64} r="3" fill="var(--accent)"/>}
    </svg>
    <p className="text-[11px] muted">Scale: {suffix}</p>
  </div>;
}

export default function JobMonitorPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [payload, setPayload] = useState<Payload>({});
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const poll = useCallback(async () => {
    try {
      const response = await fetch('/api/jobs/' + encodeURIComponent(id), { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Unable to fetch migration metrics');
      setPayload(result);
      setError(result.warning ?? '');
      const history = Array.isArray(result.samples) ? result.samples as ApiSample[] : [];
      setSamples(history.map(sample => ({ at: new Date(sample.at).getTime(), bytes: sample.bytes ?? 0, rows: sample.rows ?? 0 })).filter(sample => Number.isFinite(sample.at)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Live metrics unavailable');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    poll();
    const timer = window.setInterval(() => {
      if (!['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(String(payload.job?.status))) poll();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [poll, payload.job?.status]);

  const metrics = payload.metrics;
  const status = String(payload.job?.status ?? 'PENDING');
  const latest = samples[samples.length - 1], previous = samples[samples.length - 2];
  const sampleSeconds = latest && previous ? Math.max(0.001, (latest.at - previous.at) / 1000) : 1;
  const bytesPerSecond = latest && previous ? Math.max(0, latest.bytes - previous.bytes) / sampleSeconds : 0;
  const rowsPerSecond = latest && previous ? Math.max(0, latest.rows - previous.rows) / sampleSeconds : 0;
  const duration = metrics?.durationSeconds ?? (metrics?.startedAt ? Math.max(0, (Date.now() - new Date(metrics.startedAt).getTime()) / 1000) : null);
  const terminal = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(status);
  const statusLabel = status.toLowerCase().replaceAll('_', ' ');
  const byteSeries = useMemo(() => samples.map((sample, index) => index ? Math.max(0, sample.bytes - samples[index - 1].bytes) / Math.max(0.001, (sample.at - samples[index - 1].at) / 1000) : 0), [samples]);
  const rowSeries = useMemo(() => samples.map((sample, index) => index ? Math.max(0, sample.rows - samples[index - 1].rows) / Math.max(0.001, (sample.at - samples[index - 1].at) / 1000) : 0), [samples]);

  return <main className="max-w-6xl space-y-6">
    <Link href="/activity" className="btn"><ArrowLeft size={14}/> Back to activity</Link>
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><div className="text-xs muted font-semibold">WORKSPACE / ACTIVITY / LIVE MONITOR</div><h1 className="text-2xl font-bold mt-1">Migration monitor</h1><p className="text-sm muted mt-1">{payload.job?.pipeline?.name ?? 'Live data sync'} · Job {payload.job?.externalJobId ?? id}</p></div>
      <div className="flex items-center gap-2 text-xs rounded-full border px-3 py-2"><span className={'inline-block w-2 h-2 rounded-full ' + (terminal ? 'bg-slate-400' : 'bg-emerald-500 animate-pulse')}/><span className="capitalize font-semibold">{statusLabel}</span><span className="muted">· {loading ? 'Connecting' : '1s refresh'}</span><button className="ml-1" title="Refresh now" onClick={poll}><RefreshCw size={13}/></button></div>
    </div>

    {error && <div className="surface p-3 text-sm flex gap-2 items-start"><AlertTriangle size={15}/><span>{error} {payload.origin === 'local_snapshot' ? 'Showing last saved job state; live metrics will resume when the connected service responds.' : ''}</span></div>}

    <section className="surface p-5 space-y-3">
      <div className="flex justify-between gap-3 items-center"><div><h2 className="font-semibold">Migration progress</h2><p className="text-xs muted mt-1">Live records and bytes reported by the connected data service</p></div><span className="text-xs muted">{terminal ? 'Job finished' : 'In progress'}</span></div>
      <div className="h-3 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
        {status === 'SUCCEEDED' ? <div className="h-full w-full rounded-full" style={{ background: 'var(--accent)' }}/> : terminal ? <div className="h-full w-1/3 rounded-full bg-slate-400 opacity-60"/> : <div className="h-full w-1/3 rounded-full animate-pulse" style={{ background: 'var(--accent)' }}/>}
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs muted"><span>{terminal ? (status === 'SUCCEEDED' ? '100% · The service reported success' : 'Stopped · ' + statusLabel) : 'Processing · exact completion percentage unavailable from the connected service'}</span><span>{formatDuration(duration)} elapsed</span></div>
      {!terminal && <p className="text-xs muted">A total expected row count is not available from the job status response. The bar remains indeterminate until the service confirms success.</p>}
    </section>

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Database size={14}/> Rows loaded</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatNumber(metrics?.rowsSynced)}</div><div className="text-xs muted mt-1">{rowsPerSecond.toFixed(1)} rows/sec · current sample</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><HardDrive size={14}/> Data transferred</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatBytes(metrics?.bytesSynced)}</div><div className="text-xs muted mt-1">{formatBytes(bytesPerSecond)}/sec · current sample</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Gauge size={14}/> Throughput</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatBytes(bytesPerSecond)}/s</div><div className="text-xs muted mt-1">Calculated from successive live samples</div></div>
      <div className="surface p-4"><div className="flex items-center gap-2 text-xs muted"><Activity size={14}/> Duration</div><div className="text-2xl font-bold mt-2 tabular-nums">{formatDuration(duration)}</div><div className="text-xs muted mt-1">the connected service job runtime</div></div>
    </section>

    <section className="grid gap-4 lg:grid-cols-2">
      <div className="surface p-5"><h2 className="font-semibold mb-4">Data throughput</h2><Sparkline values={byteSeries} label="Bytes transferred per second" suffix="bytes/sec"/></div>
      <div className="surface p-5"><h2 className="font-semibold mb-4">Rows loaded</h2><Sparkline values={rowSeries} label="Rows loaded per second" suffix="rows/sec"/></div>
    </section>

    <section className="surface p-5 space-y-2"><h2 className="font-semibold">Job details</h2><div className="grid gap-3 sm:grid-cols-2 text-sm"><div><span className="muted">the connected service job ID</span><p className="font-mono text-xs mt-1 break-all">{payload.job?.externalJobId ?? id}</p></div><div><span className="muted">Last updated</span><p className="mt-1">{payload.sampledAt ? new Date(payload.sampledAt).toLocaleTimeString() : 'Waiting for first sample'}</p></div><div><span className="muted">Started</span><p className="mt-1">{metrics?.startedAt ? new Date(metrics.startedAt).toLocaleString() : '—'}</p></div><div><span className="muted">Metric source</span><p className="mt-1">Live job API · {payload.origin ?? 'waiting'}</p></div></div></section>
  </main>;
}
