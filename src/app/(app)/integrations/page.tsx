'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Boxes, Database, ShieldCheck, Trash2 } from 'lucide-react';
import { connectorTemplates, getConnectorTemplate, type ConnectorDirection } from '@/lib/connectors/catalog';
import { InlineError } from '@/components/inline-error';

type Row = Record<string, any>;
type Project = { id: string; name: string };
type Installation = { id: string; name: string; workspaceId: string | null; deploymentType: string };

async function readJson(response: Response) {
  const raw = await response.text();
  try { return raw ? JSON.parse(raw) : {}; }
  catch { throw new Error(`The server returned an unreadable response (HTTP ${response.status}).`); }
}

export default function IntegrationsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<ConnectorDirection>('SOURCE');
  const [connectorId, setConnectorId] = useState('postgres');
  const [installationId, setInstallationId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [resourceName, setResourceName] = useState('');
  const [configuration, setConfiguration] = useState<Record<string, unknown>>({});
  const [jsonMode, setJsonMode] = useState(false);
  const [configurationJson, setConfigurationJson] = useState('{}');
  const [jsonError, setJsonError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuggestion, setFormSuggestion] = useState('');
  const [notice, setNotice] = useState('');
  const [pipelineNextStep, setPipelineNextStep] = useState(false);

  const available = useMemo(() => connectorTemplates.filter(item => item.directions.includes(direction)), [direction]);
  const selected = connectorTemplates.find(item => item.id === connectorId && item.directions.includes(direction)) ?? available[0];
  const selectedConfig = selected ? getConnectorTemplate(selected.id, direction) : null;

  function blankTemplate(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(blankTemplate);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, child]) => [key, blankTemplate(child)]));
    if (typeof value === 'string' && /^<.*>$/.test(value)) return '';
    if (Array.isArray(value)) return value.map(blankTemplate);
    return value;
  }
  function updateConfig(path: string[], next: unknown) {
    setConfiguration(current => {
      const clone = structuredClone(current);
      let target: Record<string, unknown> = clone;
      for (const part of path.slice(0, -1)) {
        const child = target[part];
        target[part] = child && typeof child === 'object' && !Array.isArray(child) ? { ...(child as Record<string, unknown>) } : {};
        target = target[part] as Record<string, unknown>;
      }
      target[path[path.length - 1]] = next;
      return clone;
    });
  }
  function renderConfigField(key: string, value: unknown, path: string[] = [key]): React.ReactNode {
    const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    if (value && typeof value === 'object' && !Array.isArray(value)) return <fieldset key={path.join('.')} className="rounded-lg border p-3 space-y-3" style={{ borderColor: 'var(--line)' }}><legend className="px-1 text-xs font-semibold">{label}</legend><div className="grid gap-3 md:grid-cols-2">{Object.entries(value as Record<string, unknown>).map(([childKey, child]) => renderConfigField(childKey, child, [...path, childKey]))}</div></fieldset>;
    const secret = /password|secret|token|private.?key|credential|access.?key/i.test(key);
    const longText = /credentials_json|service_account_json|private_key|json/i.test(key);
    const input = Array.isArray(value)
      ? <label className="block text-xs font-semibold">{label}<input className="field mt-1" value={value.map(String).join(', ')} onChange={event => updateConfig(path, event.target.value.split(',').map(part => part.trim()).filter(Boolean))} placeholder="public, analytics"/><span className="mt-1 block font-normal muted">Separate values with commas.</span></label>
      : typeof value === 'boolean'
      ? <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={value} onChange={event => updateConfig(path, event.target.checked)}/>{label}</label>
      : longText
        ? <label className="block text-xs font-semibold">{label}<textarea className="field mt-1 min-h-28 font-mono text-xs" value={String(value ?? '')} onChange={event => updateConfig(path, event.target.value)} placeholder="Paste the credential content here"/></label>
        : <label className="block text-xs font-semibold">{label}<input className="field mt-1" type={secret ? 'password' : typeof value === 'number' ? 'number' : 'text'} value={value == null ? '' : String(value)} onChange={event => updateConfig(path, typeof value === 'number' ? (event.target.value === '' ? '' : Number(event.target.value)) : event.target.value)} placeholder={key === 'host' ? 'db.example.com' : key === 'port' ? '5432' : label}/></label>;
    return <div key={path.join('.')} className="min-w-0">{input}</div>;
  }

  useEffect(() => {
    if (selectedConfig) {
      const next = blankTemplate(selectedConfig) as Record<string, unknown>;
      setConfiguration(next);
      setConfigurationJson(JSON.stringify(next, null, 2));
      setJsonError('');
    }
  }, [connectorId, direction]);

  function applyJsonConfiguration() {
    try {
      const parsed: unknown = JSON.parse(configurationJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The configuration must be a JSON object.');
      setConfiguration(parsed as Record<string, unknown>);
      setJsonError('');
      setFormError('');
      return parsed as Record<string, unknown>;
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : 'Invalid JSON.');
      return null;
    }
  }

  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const responses = await Promise.all([
        fetch('/api/integrations', { cache: 'no-store' }),
        fetch('/api/engine-installations', { cache: 'no-store' }),
        fetch('/api/projects', { cache: 'no-store' }),
      ]);
      const values = await Promise.all(responses.map(readJson));
      for (let i = 0; i < responses.length; i++) {
        if (!responses[i].ok) throw new Error(values[i].error?.message ?? 'Could not load workspace resources.');
      }
      const integrationRows = values[0].integrations ?? [];
      const installationRows = values[1].installations ?? [];
      setItems(integrationRows);
      setInstallations(installationRows);
      setProjects(values[2].projects ?? []);
      setInstallationId(current => current || installationRows.find((item: Installation) => item.workspaceId)?.id || '');
      const requestedProject = new URLSearchParams(window.location.search).get('projectId');
      if (requestedProject) {
        setProjectId(requestedProject);
        const projectIntegrations = integrationRows.filter((item: Row) => item.projectId === requestedProject);
        const hasSource = projectIntegrations.some((item: Row) => item.direction === 'SOURCE');
        const hasDestination = projectIntegrations.some((item: Row) => item.direction === 'DESTINATION');
        if (hasSource && !hasDestination) setDirection('DESTINATION');
        if (hasSource && hasDestination) setPipelineNextStep(true);
      } else setProjectId(current => current || (values[2].projects?.[0]?.id ?? ''));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load integrations.');
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function createConnector() {
    setFormError('');
    setFormSuggestion('');
    setNotice('');
    if (!installationId) { setFormError('Select a service installation.'); return; }
    if (!projectId) { setFormError('Select a project.'); return; }
    if (!resourceName.trim() || resourceName.trim().length < 2) { setFormError('Enter a resource name with at least 2 characters.'); return; }
    const installation = installations.find(item => item.id === installationId);
    if (!installation?.workspaceId) { setFormError('This installation has no external workspace ID.'); setFormSuggestion('Open Connections, edit or recreate the installation with its service workspace ID, then return here.'); return; }

    const parsed = jsonMode ? applyJsonConfiguration() : configuration;
    if (!parsed) { setFormError('Correct the JSON configuration before creating the connector.'); return; }
    const requiredByConnector: Record<string, string[]> = {
      postgres: ['host', 'port', 'database', 'username', 'password'], mysql: ['host', 'port', 'database', 'username', 'password'],
      bigquery: ['project_id', 'dataset_id', 'credentials_json'], databricks: ['host', 'http_path', 'catalog', 'schema', 'access_token'],
      mssql: ['host', 'database', 'username', 'password'], oracle: ['host', 'port', 'username', 'password', 'database'],
      gcs: ['gcs_bucket', 'service_account_json'],
    };
    const missing = (requiredByConnector[connectorId] ?? []).filter(key => parsed[key] === undefined || parsed[key] === null || parsed[key] === '');
    if (missing.length) { setFormError('Complete the required connection fields: ' + missing.join(', ') + '.'); setFormSuggestion('Check the highlighted connector details and try again.'); return; }
    if (!Object.keys(parsed).length) { setFormError('This connector has no form fields available.'); return; }

    setBusy(true);
    try {
      const response = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arctic-direction': direction },
        body: JSON.stringify({
          projectId, installationId, name: resourceName.trim(), connectorType: connectorId, configuration: { ...parsed, ...(connectorId === 'postgres' && direction === 'DESTINATION' ? { disable_type_dedupe: false } : {}) },
        }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await readJson(response);
      if (!response.ok) {
        setFormError(data.error?.message ?? 'Connector creation failed.');
        setFormSuggestion(data.error?.suggestion ?? 'Check the connector fields and service installation, then try again.');
        return;
      }
      const createdDirection = direction;
      setNotice(createdDirection === 'SOURCE' ? 'Source connector created. Next, configure its destination.' : 'Destination connector created. Your integrations are ready for stream discovery.');
      setResourceName('');
      if (createdDirection === 'SOURCE') { setDirection('DESTINATION'); setConnectorId('postgres'); setPipelineNextStep(false); }
      else setPipelineNextStep(true);
      await load();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Connector creation failed.');
      setFormSuggestion('Check the service installation and network connectivity. Retry after correcting the issue.');
    } finally { setBusy(false); }
  }

  async function removeConnector(id: string) {
    if (!window.confirm('Delete this connector? Pipelines using it must be deleted first.')) return;
    setLoadError('');
    setNotice('');
    try {
      const response = await fetch('/api/integrations/' + encodeURIComponent(id), { method: 'DELETE' });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error?.message ?? 'Could not delete connector.');
      setNotice('Connector deleted.');
      await load();
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'Could not delete connector.'); }
  }

  return (
    <div className="space-y-6">
      <header>
        <div className="text-xs font-semibold tracking-widest muted">WORKSPACE / INTEGRATIONS</div>
        <h1 className="mt-1 text-2xl font-bold">Integrations</h1>
        <p className="mt-1 text-sm muted">Connect a supported database, warehouse or cloud storage resource.</p>
      </header>

      {loadError && <InlineError message={loadError} suggestion="Refresh the page or check the service and database connection." />}
      {notice && <div role="status" className="rounded-md border px-3 py-3 text-sm setup-step-content" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}><div>{notice}</div>{pipelineNextStep && <Link className="btn btn-primary mt-3" href={"/pipelines/new?projectId="+encodeURIComponent(projectId)}>Discover streams and build pipeline <Database size={13}/></Link>}</div>}

      <section className="surface space-y-4 p-4 md:p-5">
        <div className="flex items-center gap-2">
          <Database size={18} style={{ color: 'var(--teal)' }} />
          <div><h2 className="font-semibold">Add an integration</h2><p className="text-xs muted">Choose a connector and enter its connection details. Fields change automatically for each connector.</p></div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={`btn ${direction === 'SOURCE' ? 'btn-primary' : ''}`} onClick={() => { setDirection('SOURCE'); setConnectorId('postgres'); setFormError(''); }}>Source</button>
          <button type="button" className={`btn ${direction === 'DESTINATION' ? 'btn-primary' : ''}`} onClick={() => { setDirection('DESTINATION'); setConnectorId('postgres'); setFormError(''); }}>Destination</button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs font-semibold">Service installation
            <select className="field mt-1" value={installationId} onChange={event => setInstallationId(event.target.value)}>
              <option value="">Select installation</option>
              {installations.map(item => <option key={item.id} value={item.id}>{item.name}{item.workspaceId ? '' : ' · workspace ID missing'}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold">Project
            <select className="field mt-1" value={projectId} onChange={event => setProjectId(event.target.value)}>
              <option value="">Select project</option>
              {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold">Connector
            <select className="field mt-1" value={connectorId} onChange={event => { setConnectorId(event.target.value); setFormError(''); }}>
              {['Database', 'Warehouse', 'Cloud storage'].map(category => (
                <optgroup key={category} label={category}>
                  {available.filter(item => item.category === category).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">Resource name
            <input className="field mt-1" value={resourceName} onChange={event => setResourceName(event.target.value)} placeholder={direction === 'SOURCE' ? 'Production PostgreSQL' : 'Analytics BigQuery'} />
          </label>
        </div>

        {selected && <div className="rounded-md p-3 text-xs muted" style={{ background: 'var(--bg)' }}>
          <b className="text-sm" style={{ color: 'var(--fg)' }}>{selected.name} · {direction === 'SOURCE' ? 'Source' : 'Destination'}</b>
          <p className="mt-1">{selected.note}</p>
        </div>}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Connection details</h3><p className="text-xs muted">Use the guided fields or paste a complete connector configuration as JSON.</p></div><div className="flex gap-2"><button type="button" className={`btn ${!jsonMode ? 'btn-primary' : ''}`} onClick={() => { setJsonMode(false); setJsonError(''); }}>Guided form</button><button type="button" className={`btn ${jsonMode ? 'btn-primary' : ''}`} onClick={() => { setConfigurationJson(JSON.stringify(configuration, null, 2)); setJsonMode(true); setJsonError(''); }}>JSON editor</button></div></div>
          {selectedConfig && (jsonMode ? <label className="block text-xs font-semibold">Connector configuration JSON<textarea className="field mt-1 min-h-64 font-mono text-xs" spellCheck={false} value={configurationJson} onChange={event => { setConfigurationJson(event.target.value); setJsonError(''); }} placeholder={JSON.stringify(selectedConfig, null, 2)}/><span className="mt-1 block font-normal muted">Paste a JSON object matching the selected connector and direction. Do not share credentials in screenshots or logs.</span>{jsonError && <span className="mt-1 block text-red-500">{jsonError}</span>}</label> : <div className="grid gap-3 md:grid-cols-2">{Object.entries(configuration).map(([key, value]) => renderConfigField(key, value))}</div>)}
          <InlineError message={formError} suggestion={formSuggestion} />
          <p className="text-xs muted">Passwords and tokens are masked in guided mode. Connector fields must match the installed Airbyte connector version; use JSON mode for advanced options. The connected service performs final connector validation.</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
          <div className="flex items-center gap-2 text-xs muted"><ShieldCheck size={15}/> Use TLS and least-privilege credentials.</div>
          <button type="button" className="btn btn-primary" disabled={busy || loading} onClick={createConnector}>{busy ? 'Creating…' : `Create ${direction.toLowerCase()} connector`}</button>
        </div>
      </section>

      <section className="surface">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div><h2 className="font-semibold">Configured integrations ({items.length})</h2><p className="mt-1 text-xs muted">Resources already registered in this workspace.</p></div>
          <input aria-label="Filter integrations by name, connector, direction, project or status" className="field w-56" placeholder="Filter integrations" value={query} onChange={event => setQuery(event.target.value)}/>
        </div>
        <div className="table-wrap"><table><thead><tr><th>RESOURCE</th><th>TYPE</th><th>DIRECTION</th><th>PROJECT</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>
          {items.filter(item => [item.name, item.connectorType, item.direction, item.project?.name, item.status].some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase()))).map(item => (
            <tr key={item.id}><td className="font-semibold">{item.name}</td><td>{item.connectorType}</td><td>{item.direction}</td><td>{item.project?.name ?? '—'}</td><td><span className="badge">{item.status}</span></td><td><button type="button" className="btn" onClick={() => removeConnector(item.id)}><Trash2 size={13}/> Delete</button></td></tr>
          ))}
          {!items.filter(item => [item.name, item.connectorType, item.direction, item.project?.name, item.status].some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase()))).length && <tr><td colSpan={6} className="py-10 text-center muted">{loading ? 'Loading integrations…' : query.trim() ? 'No integrations match your search.' : 'No integrations yet. Add a source or destination above.'}</td></tr>}
        </tbody></table></div>
      </section>
    </div>
  );
}
