'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, ExternalLink, Plus, ShieldCheck } from 'lucide-react';
import { InlineError } from '@/components/inline-error';

type Installation = {
  id: string;
  name: string;
  deploymentType: 'CLOUD' | 'SELF_MANAGED';
  baseUrl: string;
  workspaceId: string | null;
  lastHealthCheck: string | null;
  lastSuccessAt: string | null;
  capabilities?: { capabilityKey: string; status: string; checkedAt: string; details?: unknown }[];
};

type FormValues = {
  name: string;
  deploymentType: 'CLOUD' | 'SELF_MANAGED';
  baseUrl: string;
  workspaceId: string;
  clientId: string;
  clientSecret: string;
};

async function readResponse(response: Response) {
  const raw = await response.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    const isHtml = /<!doctype html|<html/i.test(raw);
    throw new Error(isHtml
      ? `The server returned an application error (HTTP ${response.status}). Check the terminal for the API route error.`
      : `The server returned an unreadable response (HTTP ${response.status}).`);
  }
}

export default function Connections() {
  const [items, setItems] = useState<Installation[]>([]);
  const [form, setForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [formMsg, setFormMsg] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [webhookSetup, setWebhookSetup] = useState<{ url: string; secret: string; note: string } | null>(null);
  const [v, setV] = useState<FormValues>({
    name: '',
    deploymentType: 'CLOUD',
    baseUrl: ['https://api.', 'air', 'byte', '.com/v1'].join(''),
    workspaceId: '',
    clientId: '',
    clientSecret: '',
  });

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/engine-installations', {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error?.message || 'Could not load installations.');
      setItems(data.installations ?? []);
    } catch (error) {
      setTestMsg(error instanceof Error ? error.message : 'Could not load installations.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setFormMsg('');
    try {
      const response = await fetch('/api/engine-installations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(v),
        signal: AbortSignal.timeout(30000),
      });
      const data = await readResponse(response);
      if (!response.ok) {
        const issues = data.error?.issues?.fieldErrors;
        const detail = issues
          ? Object.entries(issues).map(([field, messages]) => `${field}: ${(messages as string[]).join(', ')}`).join(' · ')
          : '';
        throw new Error(data.error?.message || detail || `Save failed (${response.status}).`);
      }
      setForm(false);
      setFormMsg('');
      setWebhookSetup(data.webhook ?? null);
      setV(current => ({ ...current, name: '', workspaceId: '', clientId: '', clientSecret: '' }));
      setTestMsg('Installation saved. Test connectivity before using it.');
      await load();
    } catch (error) {
      setFormMsg(error instanceof Error ? error.message : 'Could not save installation.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this installation? It must have no source or destination integrations.')) return;
    setTestMsg('');
    try {
      const response = await fetch('/api/engine-installations/' + encodeURIComponent(id), { method: 'DELETE', signal: AbortSignal.timeout(30000) });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error?.message || 'Could not delete installation.');
      setTestMsg('Installation deleted.');
      await load();
    } catch (error) { setTestMsg(error instanceof Error ? error.message : 'Could not delete installation.'); }
  }

  async function rotateWebhook(id: string) {
    if (!confirm('Rotate this webhook secret? The previous webhook URL will stop working immediately.')) return;
    setRotatingId(id);
    setTestMsg('');
    try {
      const response = await fetch(`/api/engine-installations/${encodeURIComponent(id)}/webhook/rotate`, {
        method: 'POST',
        signal: AbortSignal.timeout(20000),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error?.message ?? 'Could not rotate webhook secret.');
      setWebhookSetup(data.webhook);
      setTestMsg('Webhook secret rotated. Update the provider notification URL now.');
      await load();
    } catch (error) {
      setTestMsg(error instanceof Error ? error.message : 'Could not rotate webhook secret.');
    } finally {
      setRotatingId(null);
    }
  }

  async function test(id: string) {
    setTestingId(id);
    setTestMsg('Testing service API connectivity…');
    try {
      const response = await fetch(`/api/engine-installations/${id}/test`, {
        method: 'POST',
        signal: AbortSignal.timeout(35000),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.ok) throw new Error(data.error || `Connection test failed (${response.status}).`);
      const supported = (data.capabilities ?? []).filter((item: any) => item.status === 'AVAILABLE').length;
      setTestMsg(`Connected successfully · ${supported} capabilities verified. Job detail and telemetry availability are reported separately.`);
      await load();
    } catch (error) {
      setTestMsg(error instanceof Error ? error.message : 'Connection test failed.');
    } finally {
      setTestingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end gap-3">
        <div>
          <div className="text-xs muted font-semibold">WORKSPACE / CONNECTIONS</div>
          <h1 className="text-2xl font-bold mt-1">Service installations</h1>
          <p className="text-sm muted mt-1">Manage secure connections to hosted or self-managed data movement services.</p>
        </div>
        <button className="btn btn-primary" onClick={() => { const next = !form; setForm(next); if (next) window.setTimeout(() => document.getElementById('installation-form')?.scrollIntoView({behavior:'smooth',block:'start'}), 100); }}><Plus size={15} /> Add installation</button>
      </div>

      <div className="surface p-4 flex gap-3 text-sm">
        <ShieldCheck size={18} style={{ color: 'var(--teal)' }} />
        <div>
          <b>Independent authentication</b>
          <p className="muted text-xs mt-1">ArcticShift sign-in and API credentials are separate. Client secrets are encrypted at rest and never returned to the browser.</p>
        </div>
      </div>

      


      {webhookSetup && (
        <section className="surface p-4 space-y-3" role="status">
          <div>
            <h2 className="font-semibold text-sm">Configure migration event notifications</h2>
            <p className="text-xs muted mt-1">Copy this URL into the Airbyte webhook notification settings. The secret is shown only once here; it is stored encrypted in ArcticShift.</p>
          </div>
          <label className="block text-xs font-semibold">Webhook URL
            <input className="field mt-1 font-mono text-xs" readOnly value={webhookSetup.url}/>
          </label>
          <label className="block text-xs font-semibold">Webhook secret
            <input className="field mt-1 font-mono text-xs" readOnly value={webhookSetup.secret}/>
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => void navigator.clipboard.writeText(webhookSetup.url)}>Copy webhook URL</button>
            <button className="btn" onClick={() => void navigator.clipboard.writeText(webhookSetup.secret)}>Copy secret</button>
            <button className="btn" onClick={() => setWebhookSetup(null)}>Dismiss</button>
          </div>
          <p className="text-xs muted">{webhookSetup.note}</p>
        </section>
      )}

      {form && (
        <section id="installation-form" className="surface p-5 scroll-mt-24">
          <h2 className="font-semibold mb-4">Configure installation</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {([
              ['name', 'Display name'],
              ['baseUrl', 'API base URL'],
              ['workspaceId', 'Workspace ID'],
              ['clientId', 'Application client ID'],
              ['clientSecret', 'Application client secret'],
            ] as const).filter(([key]) => key !== 'baseUrl' || v.deploymentType === 'SELF_MANAGED').map(([key, label]) => (
              <label key={key} className="text-xs font-semibold">
                {label}
                <input
                  className="field mt-1"
                  type={key === 'clientSecret' ? 'password' : 'text'}
                  value={v[key]}
                  autoComplete="off"
                  onChange={event => setV(current => ({ ...current, [key]: event.target.value }))}
                />
              </label>
            ))}
            <label className="text-xs font-semibold">
              Deployment type
              <select
                className="field mt-1"
                value={v.deploymentType}
                onChange={event => {
                  const deploymentType = event.target.value as FormValues['deploymentType'];
                  setV(current => ({
                    ...current,
                    deploymentType,
                    baseUrl: deploymentType === 'CLOUD' ? ['https://api.', 'air', 'byte', '.com/v1'].join('') : '',
                  }));
                }}
              >
                <option value="CLOUD">Cloud</option>
                <option value="SELF_MANAGED">Self-managed</option>
              </select>
            </label>
          </div>
          {v.deploymentType === 'CLOUD' && <p className="text-xs muted md:col-span-2">The hosted API endpoint is configured automatically.</p>}
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn" disabled={busy} onClick={() => setForm(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              disabled={busy || !v.name.trim() || !v.clientId.trim() || !v.clientSecret.trim() || !v.baseUrl.trim() || !v.workspaceId.trim()}
              onClick={save}
            >
              {busy ? 'Saving…' : 'Save installation'}
            </button>
          </div>
          {formMsg && <InlineError message={formMsg} className="mt-3" />}
        </section>
      )}

      <section className="surface">
        <div className="p-4 font-semibold">Configured installations</div>
        {items.length ? items.map(item => (
          <div key={item.id} className="border-t p-4 flex flex-wrap items-center gap-3" style={{ borderColor: 'var(--line)' }}>
            <div className="h-10 w-10 rounded-lg flex items-center justify-center" style={{ background: 'var(--frost)', color: 'var(--navy)' }}>
              <Activity size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm">{item.name}</div>
              <div className="text-xs muted">{item.deploymentType === 'CLOUD' ? 'Hosted API' : 'Self-managed API'} · Workspace {item.workspaceId || 'not specified'}</div>
              <div className="text-[11px] muted mt-1">Last check: {item.lastHealthCheck ? new Date(item.lastHealthCheck).toLocaleString() : 'Never'} · Last success: {item.lastSuccessAt ? new Date(item.lastSuccessAt).toLocaleString() : 'Not verified'}</div>
              {item.capabilities?.length ? <div className="flex flex-wrap gap-1 mt-2">{item.capabilities.map(capability => <span key={capability.capabilityKey} className="badge text-[10px]">{capability.capabilityKey.replaceAll('_', ' ')}: {capability.status.toLowerCase()}</span>)}</div> : null}
              <div className="text-[11px] mt-1 font-semibold" style={{ color: item.lastSuccessAt && (!item.lastHealthCheck || new Date(item.lastSuccessAt) >= new Date(item.lastHealthCheck)) ? 'var(--teal)' : 'var(--muted)' }}>{item.lastSuccessAt && (!item.lastHealthCheck || new Date(item.lastSuccessAt) >= new Date(item.lastHealthCheck)) ? 'HEALTHY' : item.lastHealthCheck ? 'CHECK FAILED / NEEDS RETEST' : 'NOT TESTED'}</div>
            </div>
            <button className="btn" disabled={rotatingId !== null} onClick={() => void rotateWebhook(item.id)}>{rotatingId === item.id ? 'Rotating…' : 'Configure / rotate webhook'}</button>
            <button className="btn" onClick={() => remove(item.id)}>Delete</button>
            <div className="flex flex-col items-start gap-1">
              <button className="btn" disabled={testingId !== null} onClick={() => { setTestMsg(''); void test(item.id); }}>
                {testingId === item.id ? 'Testing…' : 'Test connectivity'}
              </button>
              {testingId === item.id && testMsg && <span role="status" className="max-w-56 text-xs muted">{testMsg}</span>}
            </div>
            {item.deploymentType === 'SELF_MANAGED' && <a className="btn" href={item.baseUrl.replace('/api/public/v1', '')} target="_blank" rel="noreferrer">Open service console <ExternalLink size={13} /></a>}
          </div>
        )) : (
          <div className="p-12 text-center muted text-sm">No installations configured. Add one to discover connector definitions.</div>
        )}
        {testMsg && !testingId && <div role="status" className="border-t p-3 text-sm" style={{ borderColor: 'var(--line)' }}>{testMsg}</div>}
      </section>
    </div>
  );
}
