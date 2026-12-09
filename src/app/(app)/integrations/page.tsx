'use client';

import { useEffect, useMemo, useState } from 'react';
import { Boxes, Copy, Database, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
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
  const [configuration, setConfiguration] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuggestion, setFormSuggestion] = useState('');
  const [notice, setNotice] = useState('');

  const available = useMemo(() => connectorTemplates.filter(item => item.directions.includes(direction)), [direction]);
  const selected = connectorTemplates.find(item => item.id === connectorId && item.directions.includes(direction)) ?? available[0];
  const selectedConfig = selected ? getConnectorTemplate(selected.id, direction) : null;

  useEffect(() => {
    if (selectedConfig) setConfiguration(JSON.stringify(selectedConfig, null, 2));
  }, [connectorId, direction]);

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
      if (requestedProject) setProjectId(requestedProject);
      else setProjectId(current => current || (values[2].projects?.[0]?.id ?? ''));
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

    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(configuration);
      if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('The root JSON value must be an object.');
      parsed = value as Record<string, unknown>;
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Enter valid JSON.');
      setFormSuggestion('Check commas, quotation marks and braces. The JSON must start with { and end with }.');
      return;
    }
    const unresolved = JSON.stringify(parsed).match(/<[^<>]+>/);
    if (unresolved) {
      setFormError('Replace all placeholder values before creating this connector.');
      setFormSuggestion('The first remaining placeholder is ' + unresolved[0] + '. Use your real endpoint, username, password or cloud credential.');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arctic-direction': direction },
        body: JSON.stringify({
          projectId, installationId, name: resourceName.trim(), connectorType: connectorId, configuration: parsed,
        }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await readJson(response);
      if (!response.ok) {
        setFormError(data.error?.message ?? 'Connector creation failed.');
        setFormSuggestion(data.error?.suggestion ?? 'Check the connector fields and service installation, then try again.');
        return;
      }
      setNotice(direction === 'SOURCE' ? 'Source connector created.' : 'Destination connector created.');
      setResourceName('');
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

  async function copyExample() {
    try { await navigator.clipboard.writeText(configuration); setNotice('JSON example copied.'); }
    catch { setFormError('Clipboard access was blocked. Select and copy the JSON manually.'); }
  }

  return (
    <div className="space-y-6">
      <header>
        <div className="text-xs font-semibold tracking-widest muted">WORKSPACE / INTEGRATIONS</div>
        <h1 className="mt-1 text-2xl font-bold">Integrations</h1>
        <p className="mt-1 text-sm muted">Connect a supported database, warehouse or cloud storage resource.</p>
      </header>

      {loadError && <InlineError message={loadError} suggestion="Refresh the page or check the service and database connection." />}
      {notice && <div role="status" className="rounded-md border px-3 py-2 text-sm" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>{notice}</div>}

      <section className="surface space-y-4 p-4 md:p-5">
        <div className="flex items-center gap-2">
          <Database size={18} style={{ color: 'var(--teal)' }} />
          <div><h2 className="font-semibold">Add an integration</h2><p className="text-xs muted">Choose the direction and connector. ArcticShift provides a JSON starter configuration for it.</p></div>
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

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="text-sm font-semibold">JSON configuration</h3><p className="text-xs muted">Replace every placeholder with values from your database or cloud provider.</p></div>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={() => selectedConfig && setConfiguration(JSON.stringify(selectedConfig, null, 2))}><RefreshCw size={13}/> Reset example</button>
              <button type="button" className="btn" onClick={copyExample}><Copy size={13}/> Copy JSON</button>
            </div>
          </div>
          <textarea aria-label="Connector JSON configuration" spellCheck={false} className="field min-h-72 font-mono text-xs leading-5" value={configuration} onChange={event => setConfiguration(event.target.value)} />
          <InlineError message={formError} suggestion={formSuggestion} />
          <p className="text-xs muted">Templates are starter examples. Connector requirements can differ by version; the connected service's published specification is authoritative. Secrets are sent to the server for connector creation and should never be pasted into support messages or screenshots.</p>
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
