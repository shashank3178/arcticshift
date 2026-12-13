'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Bell, Check, Clock3, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';

type Rule = {
  id: string; name: string; type: string; severity: string; enabled: boolean;
  threshold: number; windowMinutes: number; pipelineId: string | null;
  pipeline?: { id: string; name: string } | null;
};
type Incident = {
  id: string; status: string; severity: string; title: string; description: string;
  firstSeenAt: string; lastSeenAt: string; pipeline?: { id: string; name: string } | null;
  job?: { id: string; status: string } | null; rule: { name: string; type: string };
};
type Pipeline = { id: string; name: string };

const types = [
  { value: 'REPEATED_FAILURES', label: 'Repeated failures', help: 'Alert when failed or incomplete runs exceed a count in the time window.' },
  { value: 'NO_SUCCESS', label: 'No successful sync', help: 'Alert when a pipeline has no successful run within the time window.' },
  { value: 'LONG_RUNNING', label: 'Long-running migration', help: 'Alert when an active job exceeds the time window.' },
  { value: 'STALE_TELEMETRY', label: 'Stale telemetry', help: 'Alert when an active job has no recent provider observations.' },
  { value: 'THROUGHPUT_REGRESSION', label: 'Throughput regression', help: 'Alert when observed byte throughput drops below its recent baseline.' },
];
const severityClass = (value: string) => value === 'CRITICAL' ? 'text-rose-700 bg-rose-50' : value === 'WARNING' ? 'text-amber-800 bg-amber-50' : 'text-sky-700 bg-sky-50';

export default function AlertsPage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [status, setStatus] = useState('OPEN');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('Repeated migration failures');
  const [type, setType] = useState('REPEATED_FAILURES');
  const [severity, setSeverity] = useState('WARNING');
  const [pipelineId, setPipelineId] = useState('');
  const [threshold, setThreshold] = useState(3);
  const [windowMinutes, setWindowMinutes] = useState(60);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rulesResponse, alertsResponse, pipelineResponse] = await Promise.all([
        fetch('/api/alerts/rules', { cache: 'no-store' }),
        fetch('/api/alerts?status=' + status, { cache: 'no-store' }),
        fetch('/api/pipelines', { cache: 'no-store' }),
      ]);
      const [rulesData, alertsData, pipelineData] = await Promise.all([rulesResponse.json(), alertsResponse.json(), pipelineResponse.json()]);
      if (!rulesResponse.ok || !alertsResponse.ok) throw new Error('Unable to load alert data.');
      setRules(rulesData.rules ?? []);
      setIncidents(alertsData.incidents ?? []);
      setCounts(Object.fromEntries((alertsData.counts ?? []).map((item: any) => [item.status, item._count?._all ?? 0])));
      setPipelines((pipelineData.pipelines ?? []).map((p: any) => ({ id: p.id, name: p.name })));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load alerts.');
    } finally { setLoading(false); }
  }, [status]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function createRule(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const response = await fetch('/api/alerts/rules', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, type, severity, pipelineId: pipelineId || null, threshold, windowMinutes }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? 'Could not create alert rule.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create alert rule.'); }
    finally { setSaving(false); }
  }

  async function changeIncident(id: string, nextStatus: string) {
    try {
      const response = await fetch('/api/alerts/' + encodeURIComponent(id), {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: nextStatus }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? 'Could not update alert.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update alert.'); }
  }

  async function toggleRule(rule: Rule) {
    const response = await fetch('/api/alerts/rules/' + encodeURIComponent(rule.id), {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: !rule.enabled }),
    });
    if (!response.ok) { setError('Could not update alert rule.'); return; }
    await load();
  }

  async function deleteRule(rule: Rule) {
    if (!window.confirm('Delete this alert rule and its alert history?')) return;
    const response = await fetch('/api/alerts/rules/' + encodeURIComponent(rule.id), { method: 'DELETE' });
    if (!response.ok) { setError('Could not delete alert rule.'); return; }
    await load();
  }

  const activeCount = (counts.OPEN ?? 0) + (counts.ACKNOWLEDGED ?? 0);
  return <div className="space-y-6 min-w-0">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><div className="text-xs muted font-semibold">WORKSPACE / OPERATIONS</div><h1 className="text-2xl font-bold mt-1">Alerts & intelligence</h1><p className="text-sm muted mt-1">Detect migration failures, missed delivery objectives and degrading execution before they become incidents.</p></div>
      <button className="btn" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Refresh</button>
    </div>
    {error && <div className="surface p-3 text-sm text-rose-700" role="alert">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="surface p-4"><div className="flex justify-between text-sm muted"><span>Active alerts</span><ShieldAlert size={17}/></div><div className="metric mt-2">{activeCount}</div><p className="text-xs muted mt-1">Open or acknowledged incidents in this view.</p></div>
      <div className="surface p-4"><div className="flex justify-between text-sm muted"><span>Alert rules</span><Bell size={17}/></div><div className="metric mt-2">{rules.length}</div><p className="text-xs muted mt-1">{rules.filter(rule => rule.enabled).length} enabled monitoring rules.</p></div>
      <div className="surface p-4"><div className="flex justify-between text-sm muted"><span>Detection engine</span><Clock3 size={17}/></div><div className="text-xl font-bold mt-2">Scheduled</div><p className="text-xs muted mt-1">Evaluated by the authenticated observability worker.</p></div>
    </div>

    <section className="surface p-4">
      <div className="flex items-center gap-2"><Plus size={17}/><h2 className="font-semibold">Create alert rule</h2></div>
      <p className="text-xs muted mt-1">Rules are evaluated on the scheduled worker cadence. Choose a pipeline or apply the rule across the workspace.</p>
      <form onSubmit={createRule} className="grid gap-3 mt-4 md:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs muted">Rule name<input className="field mt-1" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={100} required/></label>
        <label className="text-xs muted">Detection type<select className="field mt-1" value={type} onChange={e => setType(e.target.value)}>{types.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="text-xs muted">Severity<select className="field mt-1" value={severity} onChange={e => setSeverity(e.target.value)}><option value="INFO">Info</option><option value="WARNING">Warning</option><option value="CRITICAL">Critical</option></select></label>
        <label className="text-xs muted">Pipeline scope<select className="field mt-1" value={pipelineId} onChange={e => setPipelineId(e.target.value)}><option value="">All workspace pipelines</option>{pipelines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {(type === 'REPEATED_FAILURES' || type === 'THROUGHPUT_REGRESSION') && <label className="text-xs muted">{type === 'REPEATED_FAILURES' ? 'Failure count threshold' : 'Throughput drop (%)'}<input className="field mt-1" type="number" min={1} max={100} value={threshold} onChange={e => setThreshold(Number(e.target.value))}/></label>}
        <label className="text-xs muted">Time window (minutes)<input className="field mt-1" type="number" min={5} max={10080} value={windowMinutes} onChange={e => setWindowMinutes(Number(e.target.value))}/></label>
        <div className="md:col-span-2 xl:col-span-2 flex items-end"><button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create rule'}</button></div>
      </form>
      <p className="text-xs muted mt-3">{types.find(item => item.value === type)?.help}</p>
    </section>

    <section className="surface min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="font-semibold">Incident inbox</h2><p className="text-xs muted mt-1">Deduplicated incidents with acknowledge and resolve controls.</p></div><select className="field w-44" value={status} onChange={e => setStatus(e.target.value)}><option value="OPEN">Open</option><option value="ACKNOWLEDGED">Acknowledged</option><option value="RESOLVED">Resolved</option><option value="ALL">All statuses</option></select></div>
      <div className="divide-y" style={{borderColor:'var(--line)'}}>
        {incidents.map(incident => <article key={incident.id} className="p-4 flex flex-col gap-3 md:flex-row md:items-start">
          <div className="mt-0.5"><AlertTriangle size={18} className={incident.severity === 'CRITICAL' ? 'text-rose-600' : incident.severity === 'WARNING' ? 'text-amber-600' : 'text-sky-600'}/></div>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-sm">{incident.title}</h3><span className={'badge ' + severityClass(incident.severity)}>{incident.severity}</span><span className="badge">{incident.status}</span></div><p className="text-sm mt-1">{incident.description}</p><p className="text-xs muted mt-2">{incident.pipeline?.name ?? 'Workspace-wide'} · {incident.rule.name} · Last seen {new Date(incident.lastSeenAt).toLocaleString()}</p>{incident.job && <a className="text-xs font-semibold mt-2 inline-block" style={{color:'var(--blue)'}} href={'/activity/' + incident.job.id}>Open migration run →</a>}</div>
          <div className="flex shrink-0 gap-2">{incident.status === 'OPEN' && <button className="btn" onClick={() => void changeIncident(incident.id, 'ACKNOWLEDGED')}>Acknowledge</button>}{incident.status !== 'RESOLVED' && <button className="btn" onClick={() => void changeIncident(incident.id, 'RESOLVED')}><Check size={13}/> Resolve</button>}{incident.status === 'RESOLVED' && <button className="btn" onClick={() => void changeIncident(incident.id, 'OPEN')}>Reopen</button>}</div>
        </article>)}
        {!incidents.length && <div className="p-12 text-center"><Bell size={24} className="mx-auto muted"/><p className="font-semibold mt-2">No {status === 'ALL' ? '' : status.toLowerCase()} alerts</p><p className="text-xs muted mt-1">The worker will create incidents when configured conditions are detected.</p></div>}
      </div>
    </section>

    <section className="surface">
      <div className="p-4"><h2 className="font-semibold">Configured rules</h2><p className="text-xs muted mt-1">Rules are isolated to the active workspace.</p></div>
      <div className="table-wrap"><table><thead><tr><th>RULE</th><th>TYPE</th><th>SEVERITY</th><th>SCOPE</th><th>WINDOW / THRESHOLD</th><th>STATE</th><th>ACTIONS</th></tr></thead><tbody>
        {rules.map(rule => <tr key={rule.id}><td className="font-semibold">{rule.name}</td><td className="text-xs">{types.find(item => item.value === rule.type)?.label ?? rule.type}</td><td><span className={'badge ' + severityClass(rule.severity)}>{rule.severity}</span></td><td className="text-xs">{rule.pipeline?.name ?? 'All pipelines'}</td><td className="text-xs">{rule.windowMinutes} min · {rule.threshold}</td><td><span className="badge">{rule.enabled ? 'Enabled' : 'Paused'}</span></td><td><div className="flex gap-2"><button className="btn" onClick={() => void toggleRule(rule)}>{rule.enabled ? 'Pause' : 'Enable'}</button><button className="btn" title="Delete rule" onClick={() => void deleteRule(rule)}><Trash2 size={13}/></button></div></td></tr>)}
        {!rules.length && <tr><td colSpan={7} className="py-8 text-center muted">No alert rules configured yet.</td></tr>}
      </tbody></table></div>
    </section>
    <p className="text-[11px] muted">Alerts are based on persisted provider observations and job states. Throughput regression requires enough valid consecutive byte samples; unsupported or missing metrics do not generate fabricated alerts.</p>
  </div>;
}
