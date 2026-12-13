'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Activity } from 'lucide-react';

function bytes(value: string | number | null | undefined) {
  if (value == null) return 'Not reported';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Not reported';
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 4);
  return (n / 1024 ** i).toFixed(i ? 2 : 0) + ' ' + units[i];
}
function rows(value: string | number | null | undefined) {
  if (value == null) return 'Not reported';
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat().format(n) : 'Not reported';
}

export default function ActivityPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [error, setError] = useState('');
  const polling = useRef(false);

  const load = useCallback(async () => {
    const response = await fetch('/api/jobs', { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error?.message ?? 'Unable to load jobs');
      return [];
    }
    setJobs(payload.jobs ?? []);
    setError('');
    return payload.jobs ?? [];
  }, []);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (polling.current || stopped) return;
      polling.current = true;
      try {
        const list = await load();
        const active = list.filter((job: any) => ['PENDING', 'QUEUED', 'RUNNING'].includes(job.status)).slice(0, 10);
        if (active.length) {
          await Promise.all(active.map((job: any) =>
            fetch('/api/jobs/' + encodeURIComponent(job.id), { cache: 'no-store' }).catch(() => null),
          ));
          if (!stopped) await load();
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to refresh activity.');
      } finally {
        polling.current = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 5000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [load]);

  async function refresh(id: string) {
    try {
      const response = await fetch('/api/jobs/' + encodeURIComponent(id), { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? 'Refresh failed');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Refresh failed.');
    }
  }

  return <div className="space-y-6 min-w-0">
    <div>
      <div className="text-xs muted font-semibold">WORKSPACE / ACTIVITY</div>
      <h1 className="text-2xl font-bold mt-1">Migration activity</h1>
      <p className="text-sm muted mt-1">Persisted migration jobs and provider-reported records and bytes.</p>
    </div>
    {error && <div className="surface p-3 text-sm" role="alert">{error}</div>}
    <section className="surface min-w-0">
      <div className="p-4 font-semibold">Job runs ({jobs.length})</div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th className="hidden xl:table-cell">JOB ID</th><th>PIPELINE</th>
            <th className="hidden lg:table-cell">PROJECT</th><th className="hidden xl:table-cell">TYPE</th>
            <th>STATUS</th><th>ROWS LOADED</th><th>TRANSFERRED</th>
            <th className="hidden lg:table-cell">CREATED</th><th>ACTIONS</th>
          </tr></thead>
          <tbody>
            {jobs.map(job => <tr key={job.id}>
              <td className="hidden xl:table-cell font-mono text-xs">{job.externalJobId}</td>
              <td>{job.pipeline.name}</td>
              <td className="hidden lg:table-cell">{job.pipeline.project.name}</td>
              <td className="hidden xl:table-cell">{job.jobType}</td>
              <td><span className="badge">{job.status}</span></td>
              <td className="text-xs">{rows(job.rowsSynced)}</td>
              <td className="text-xs">{bytes(job.bytesSynced)}</td>
              <td className="hidden lg:table-cell text-xs">{new Date(job.createdAt).toLocaleString()}</td>
              <td><div className="flex flex-nowrap items-center gap-2 whitespace-nowrap"><a className="btn inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap" href={'/activity/' + job.id}><Activity size={13} className="shrink-0"/><span>Monitor</span></a><button className="btn inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap" onClick={() => refresh(job.id)}><RefreshCw size={13} className="shrink-0"/><span>Refresh</span></button></div></td>
            </tr>)}
            {!jobs.length && <tr><td colSpan={9} className="py-12 text-center muted">No migration jobs have been started.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="px-4 pb-4 text-xs muted">Active jobs refresh every 5 seconds. Provider update frequency may be slower; the monitor reports the actual observation time.</p>
    </section>
  </div>;
}
