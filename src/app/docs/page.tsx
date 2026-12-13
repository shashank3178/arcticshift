import Link from 'next/link';
import { connectorTemplates } from '@/lib/connectors/catalog';
import {
  Activity, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Boxes, BookOpen,
  ChevronRight, Clock3, Code2, Database, KeyRound, Layers3,
  RefreshCw, ShieldCheck, Workflow, Wrench,
} from 'lucide-react';

const groups = [
  {
    title: 'GETTING STARTED', items: [
      { id: 'overview', title: 'Platform overview', icon: Layers3 },
      { id: 'concepts', title: 'Core concepts', icon: BookOpen },
      { id: 'workspace', title: 'Workspace setup', icon: KeyRound },
    ]
  },
  {
    title: 'CONNECT DATA', items: [
      { id: 'source', title: 'Configure a source', icon: ArrowDownToLine },
      { id: 'destination', title: 'Configure a destination', icon: Database },
      { id: 'connector-config', title: 'Connector JSON', icon: Code2 },
    ]
  },
  {
    title: 'BUILD AND OPERATE', items: [
      { id: 'discover', title: 'Discover streams', icon: RefreshCw },
      { id: 'pipelines', title: 'Create a pipeline', icon: Workflow },
      { id: 'sync-modes', title: 'Sync modes', icon: ArrowLeftRight },
      { id: 'schedule', title: 'Schedules and namespaces', icon: Clock3 },
      { id: 'monitor', title: 'Run and monitor', icon: Activity },
    ]
  },
  {
    title: 'REFERENCE', items: [
      { id: 'security', title: 'Security', icon: ShieldCheck },
      { id: 'troubleshooting', title: 'Troubleshooting', icon: Wrench },
    ]
  },
];

function SectionHeading({ number, children }: { number: string; children: React.ReactNode }) {
  return <div className="flex items-start gap-3"><span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--frost)] text-xs font-bold" style={{ color: 'var(--teal)' }}>{number}</span><h2 className="text-xl font-bold tracking-tight sm:text-2xl">{children}</h2></div>;
}

function Note({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border p-4 text-sm leading-6" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>{children}</div>;
}

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-black shadow-[0_4px_18px_rgba(0,0,0,.28)]">
        <div className="mx-auto flex h-[68px] max-w-[1500px] items-center justify-between gap-6 px-5 lg:px-8">
          <Link href="/" aria-label="ArcticShift home" className="flex shrink-0 items-center">
            <img src="https://res.cloudinary.com/ddtqsfyj/image/upload/v1796382766/arcticshift-inverse-2048.png" alt="ArcticShift" className="h-18 w-auto max-w-[205px] object-contain" />
          </Link>
          <nav className="flex shrink-0 items-center gap-4 text-[12px] font-semibold"><Link href="/connectors" className="hidden text-white/80 transition hover:text-white sm:inline">Connectors</Link>
            <Link href="/auth/login?returnTo=/dashboard" className="hidden text-white/80 transition hover:text-white sm:inline">Sign in</Link>
            <Link href="/dashboard" className="bg-white px-4 py-2.5 text-[#111116] transition hover:bg-cyan-100">Open workspace <ArrowUpRight size={13} className="ml-1 inline" /></Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] px-4 pb-16 pt-[92px] sm:px-6 lg:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-[250px_minmax(0,1fr)] xl:gap-12">
          <aside className="z-40 max-h-[calc(100vh-108px)] overflow-y-auto rounded-xl border p-3 lg:fixed" style={{ top: '84px', left: 'max(24px, calc((100vw - 1500px) / 2 + 32px))', width: '250px', borderColor: 'var(--line)', background: 'var(--panel)' }}>
            <nav aria-label="Documentation sidebar" className="space-y-4">
              {groups.map(group => <div key={group.title}>
                <div className="mb-1 px-2 text-[9px] font-bold tracking-[.16em] muted">{group.title}</div>
                <div className="space-y-0.5">{group.items.map(({ id, title, icon: Icon }) => <a key={id} href={'#' + id} className="flex items-center gap-2 rounded-md px-2 py-2 text-[12px] font-medium muted transition hover:bg-[var(--bg)] hover:text-[var(--fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ scrollMarginTop: '90px' }}><Icon size={14} /><span className="flex-1">{title}</span><ChevronRight size={12} className="opacity-40" /></a>)}</div>
              </div>)}
            </nav>
            <div className="mt-5 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
              <Link href="/dashboard" className="flex items-center justify-between rounded-md px-2 py-2 text-xs font-semibold" style={{ color: 'var(--teal)' }}>Go to workspace <ArrowUpRight size={13} /></Link>
            </div>
          </aside>

          <main className="min-w-0 space-y-6 lg:col-start-2">
            <section id="overview" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="01">Platform overview</SectionHeading>
              <p className="text-sm leading-7 muted">ArcticShift is the management and orchestration layer around data movement. It organizes workspaces, projects, service installations, source and destination integrations, pipeline configuration, and execution history. The connected execution service performs connector operations and transfers records.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {[{ title: 'Connect', text: 'Register source and destination systems with connector-specific configuration.', icon: Boxes }, { title: 'Configure', text: 'Discover streams and choose what to sync, how to write it, and when to run.', icon: Workflow }, { title: 'Observe', text: 'Inspect job status, duration, and the metrics returned by the execution service.', icon: Activity }].map(({ title, text, icon: Icon }) => <div key={title} className="rounded-lg border p-4" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}><Icon size={18} style={{ color: 'var(--teal)' }} /><h3 className="mt-3 text-sm font-bold">{title}</h3><p className="mt-1 text-xs leading-5 muted">{text}</p></div>)}
              </div>
              <Note><b>Important distinction:</b> creating a connector stores connection configuration; creating a pipeline defines a replication workflow; running a pipeline starts a sync job. These are separate actions and success at one stage does not guarantee success at the next.</Note>
            </section>

            <section id="concepts" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="02">Core concepts</SectionHeading>
              <div className="space-y-3 text-sm leading-6">
                <p><b>Workspace:</b> the tenant boundary used to organize members and resources.</p>
                <p><b>Project:</b> a logical grouping for related integrations and pipelines.</p>
                <p><b>Service installation:</b> the configured connection from ArcticShift to the external execution service. Its service workspace identifier is not the same as an ArcticShift workspace or project ID.</p>
                <p><b>Connector:</b> the implementation that knows how to read from a source system or write to a destination system. A configured source or destination is an instance of that connector plus its connection settings.</p>
                <p><b>Stream:</b> a logical collection of records. For a relational database it often maps to a table; for an API it may map to an endpoint or resource; for object storage it may represent a set of files.</p>
                <p><b>Pipeline:</b> the configured relationship between a source and destination, including selected streams, sync modes, destination settings, and schedule.</p>
                <p><b>Sync job:</b> one execution of a pipeline. A pipeline can have multiple jobs over time.</p>
              </div>
              <Note>These terms follow the general source → stream → destination → connection model described in <a className="font-semibold underline" href="https://docs.airbyte.com/platform/using-airbyte/core-concepts" target="_blank" rel="noreferrer">Airbyte's core concepts</a>. ArcticShift's screens, API contracts, and available features remain the source of truth for this application.</Note>
            </section>

            <section id="workspace" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="03">Workspace setup</SectionHeading>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>Sign in and create or select the workspace you want to use.</li>
                <li>Create a project for the data movement workload. Keep projects organized by environment or business domain.</li>
                <li>Open <Link className="font-semibold underline" href="/connections">Connections</Link> and add a service installation.</li>
                <li>Choose the deployment type and enter the external service workspace identifier and API credentials requested by the form.</li>
                <li>Save the installation and use the connectivity test. This tests ArcticShift's connection to the service API; it does not prove that each database endpoint or connector credential is valid.</li>
              </ol>
              <Note><b>Network reachability:</b> a hosted worker cannot connect to a database address such as <code>localhost</code> on your laptop. The database must be reachable from the worker, or the execution service must run in a network that can reach it. Apply firewall allowlists and TLS as appropriate.</Note>
            </section>

            <section id="source" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="04">Configure a source</SectionHeading>
              <p className="text-sm leading-7 muted">A source is the system from which records are read. It may be a database, warehouse, SaaS API, or file/object store. Source connector requirements vary: a database connector may need host, port, database, schema, and credentials, while an API connector may need a base URL, authentication, and rate-limit settings.</p>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>Open <Link className="font-semibold underline" href="/integrations">Integrations</Link> and select <b>Source</b>.</li>
                <li>Choose the service installation and project that will own the source.</li>
                <li>Select the connector that matches the system you are reading from.</li>
                <li>Give the resource a recognizable name, such as <code>Production PostgreSQL</code>.</li>
                <li>Fill the JSON configuration using the selected connector's required fields. Use a dedicated read-only account where the connector supports it.</li>
                <li>Create the source. If the service rejects the configuration, read the returned validation message and compare the submitted fields with the connector's specification.</li>
              </ol>
              <Note>For database sources, grant only the permissions required to list schemas and read the selected tables. Some sources that use change data capture require additional database-level configuration; follow the documentation for the exact source connector and version.</Note>
            </section>

            <section id="destination" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="05">Configure a destination</SectionHeading>
              <p className="text-sm leading-7 muted">A destination is the system where replicated records are written. Common destinations include databases, warehouses, data lakes, and object storage. Destination configuration often includes a target database/schema, bucket/container, region, and credentials or workload identity.</p>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>In <Link className="font-semibold underline" href="/integrations">Integrations</Link>, choose <b>Destination</b>.</li>
                <li>Select the same project and compatible service installation used by the source.</li>
                <li>Choose the destination connector and enter a clear resource name.</li>
                <li>Configure the target namespace and access credentials. Prefer scoped roles, service accounts, or managed identity over broad administrator credentials.</li>
                <li>Create the destination, then verify that the execution service can reach it and that the account can create or write the required objects.</li>
              </ol>
              <Note>Do not assume a source connector's JSON can be reused for a destination. Even when the same product supports both directions, source and destination connectors can have different configuration schemas and capabilities.</Note>
            </section>

            <section id="connector-config" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <span id="connectors" className="scroll-mt-24" /><SectionHeading number="06">Connector JSON: what the fields mean</SectionHeading>
              <p className="text-sm leading-7 muted">The Integrations form provides a starter JSON object for each connector and direction. It is a convenience template, not a universal connector schema and not a complete Airbyte protocol manifest. Field names, types, required values, authentication methods, and optional settings are connector- and version-specific.</p>
              <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--line)' }}>
                <table className="w-full min-w-[540px] text-left text-xs"><thead style={{ background: 'var(--bg)' }}><tr><th className="p-3">Field group</th><th className="p-3">Typical purpose</th><th className="p-3">What to verify</th></tr></thead><tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                  <tr><td className="p-3 font-semibold">Endpoint</td><td className="p-3 muted">Host, port, account, URL, region, or HTTP path.</td><td className="p-3 muted">Correct endpoint, port, region, and network route.</td></tr>
                  <tr><td className="p-3 font-semibold">Database / namespace</td><td className="p-3 muted">Database, dataset, schema, catalog, bucket, or container.</td><td className="p-3 muted">Exact name, location, case sensitivity, and permissions.</td></tr>
                  <tr><td className="p-3 font-semibold">Authentication</td><td className="p-3 muted">Username/password, token, key, service account, or role.</td><td className="p-3 muted">Expected JSON type and supported auth method for that version.</td></tr>
                  <tr><td className="p-3 font-semibold">TLS / tunnel</td><td className="p-3 muted">Encryption and network access options.</td><td className="p-3 muted">Allowed enum values, certificate settings, and deployment support.</td></tr>
                  <tr><td className="p-3 font-semibold">Advanced options</td><td className="p-3 muted">Replication, discovery, performance, or file-format behavior.</td><td className="p-3 muted">Only add options documented by the connector's spec.</td></tr>
                </tbody></table>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-6">
                <b>Do not copy a JSON example blindly.</b> The current ArcticShift catalog contains illustrative starter objects. It does not dynamically fetch and render the selected connector's live <code>connectionSpecification</code>. Therefore, a sample may need adjustment for the installed connector version. The external service's validation response and published connector specification take precedence.
              </div>
              <h3 className="text-sm font-bold">Connector-specific JSON templates</h3>
              <p className="text-xs leading-5 muted">These examples are rendered directly from ArcticShift's connector catalog, the same catalog used to prefill the Integrations form. Each supported connector is shown separately for source and destination. They are starter configurations, not a claim that every installed upstream connector version uses identical fields; the connected service's published specification and validation remain authoritative.</p>
              <div className="space-y-4">
                {connectorTemplates.map(connector => <article key={connector.id} className="overflow-hidden rounded-lg border" style={{ borderColor: 'var(--line)' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                    <div><h4 className="text-sm font-bold">{connector.name}</h4><p className="mt-1 text-xs muted">{connector.category} · {connector.note}</p></div>
                    <span className="text-[10px] font-semibold tracking-wider muted">{connector.id.toUpperCase()}</span>
                  </div>
                  <div className="grid gap-0 md:grid-cols-2">
                    {connector.directions.includes('SOURCE') && <div className="min-w-0 p-4"><h5 className="mb-2 text-xs font-bold">SOURCE JSON</h5><pre className="max-h-80 overflow-auto rounded-md p-3 text-[11px] leading-5" style={{ background: 'var(--bg)' }}>{JSON.stringify(connector.source ?? {}, null, 2)}</pre></div>}
                    {connector.directions.includes('DESTINATION') && <div className="min-w-0 border-t p-4 md:border-l md:border-t-0" style={{ borderColor: 'var(--line)' }}><h5 className="mb-2 text-xs font-bold">DESTINATION JSON</h5><pre className="max-h-80 overflow-auto rounded-md p-3 text-[11px] leading-5" style={{ background: 'var(--bg)' }}>{JSON.stringify(connector.destination ?? {}, null, 2)}</pre></div>}
                  </div>
                </article>)}
              </div>
              <Note>Replace every placeholder before creating a connector. Do not assume that a template supports every authentication mode, replication method, or optional property. The connector installed in your execution service determines the exact accepted schema.</Note>
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <a className="inline-flex items-center gap-1 underline" href="https://docs.airbyte.com/platform/connector-specification-reference" target="_blank" rel="noreferrer">Airbyte connector specification reference <ArrowUpRight size={12} /></a>
                <a className="inline-flex items-center gap-1 underline" href="https://docs.airbyte.com/integrations" target="_blank" rel="noreferrer">Airbyte connector catalog <ArrowUpRight size={12} /></a>
                <a className="inline-flex items-center gap-1 underline" href="https://docs.airbyte.com/platform/connector-development/connector-builder-ui/overview" target="_blank" rel="noreferrer">Connector Builder and manifests <ArrowUpRight size={12} /></a>
              </div>
            </section>

            <section id="discover" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="07">Discover streams</SectionHeading>
              <p className="text-sm leading-7 muted">Discovery asks the source connector what data is available. A discovered catalog may include streams, namespaces, JSON schemas, primary keys, and supported sync capabilities. A stream often corresponds to a table for relational sources, but it is not always a table.</p>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>Open the pipeline creation flow and select the project, source, and destination.</li>
                <li>Run stream discovery and wait for the execution service to return the catalog.</li>
                <li>Review the discovered stream names and namespaces. Check that the expected tables or resources are present.</li>
                <li>Select only the streams required for this pipeline. Avoid selecting sensitive or unnecessary data.</li>
                <li>If the source schema has changed, use Rediscover to request a fresh catalog before updating stream selection.</li>
              </ol>
              <Note>Discovery is not the same as syncing. A stream appearing in the catalog means the source connector reported it; it does not mean records have already been transferred or that the destination is writable.</Note>
            </section>

            <section id="pipelines" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="08">Create a pipeline</SectionHeading>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>Open <Link className="font-semibold underline" href="/pipelines/new">Create pipeline</Link> from the Pipelines page.</li>
                <li>Select the project and enter a descriptive name. ArcticShift currently requires at least two characters.</li>
                <li>Select a source and destination that belong to the selected project and compatible service installation/workspace.</li>
                <li>Discover streams, select the required streams, and configure a supported sync mode for each selected stream.</li>
                <li>Set the destination namespace or schema options offered by the form, plus any stream prefix if available.</li>
                <li>Choose a manual or recurring schedule, review the configuration, and create the pipeline.</li>
              </ol>
              <Note>Creating the pipeline saves its configuration. Use <b>Run now</b> when you want to initiate an immediate sync. Review destructive write modes before using them against a destination containing important data.</Note>
            </section>

            <section id="sync-modes" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="09">Understand sync modes</SectionHeading>
              <p className="text-sm leading-7 muted">A sync mode combines how a source is read with how the destination is written. The actual choices shown for a stream depend on the capabilities declared by both connectors.</p>
              <div className="space-y-3">
                <div className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><h3 className="text-sm font-bold">Full Refresh</h3><p className="mt-1 text-sm leading-6 muted">Read the entire stream on each sync. This is simple but can take longer and use more source/destination resources for large datasets.</p></div>
                <div className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><h3 className="text-sm font-bold">Incremental</h3><p className="mt-1 text-sm leading-6 muted">Read records added or changed since the previous successful state, using a cursor or change-data-capture mechanism supported by the source connector. The first incremental run may behave like a full read.</p></div>
                <div className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><h3 className="text-sm font-bold">Append</h3><p className="mt-1 text-sm leading-6 muted">Write new records alongside existing destination records. Repeated full-refresh appends can create duplicates if the destination or downstream model does not deduplicate them.</p></div>
                <div className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><h3 className="text-sm font-bold">Overwrite</h3><p className="mt-1 text-sm leading-6 muted">Replace the destination data for the stream. Treat this as destructive to existing destination contents.</p></div>
                <div className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><h3 className="text-sm font-bold">Deduplication</h3><p className="mt-1 text-sm leading-6 muted">Some connector combinations support deduplicated destination behavior, typically using a primary key and/or cursor. It is not available for every stream or destination.</p></div>
              </div>
              <Note>These are conceptual descriptions, not a promise that every mode is available in ArcticShift for every connector. Airbyte documents the distinction between read modes (full refresh/incremental) and destination write modes (append/overwrite/deduped); the intersection of source and destination capabilities determines the valid choices.</Note>
              <a className="inline-flex items-center gap-1 text-xs font-semibold underline" href="https://docs.airbyte.com/platform/using-airbyte/core-concepts/sync-modes" target="_blank" rel="noreferrer">Read Airbyte's sync mode reference <ArrowUpRight size={12} /></a>
            </section>

            <section id="schedule" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="10">Schedules and destination namespaces</SectionHeading>
              <h3 className="text-sm font-bold">Scheduling</h3>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-6">
                <li><b>Manual:</b> a user starts the sync with Run now.</li>
                <li><b>Recurring:</b> the execution service starts syncs according to the schedule configured for the pipeline.</li>
                <li>Confirm the timezone used by the schedule. ArcticShift's cron schedule configuration is interpreted in UTC.</li>
                <li>Choose an interval that the source API, database, and destination can sustain. Avoid overlapping runs unless the execution service explicitly supports them.</li>
              </ul>
              <h3 className="text-sm font-bold">Destination namespace and stream prefix</h3>
              <p className="text-sm leading-7 muted">A destination namespace identifies where replicated streams are written, such as a database schema or dataset. A stream prefix can help distinguish tables from different sources. Verify the final destination names before running the pipeline, especially when multiple pipelines share a destination.</p>
              <Note>Destination namespace behavior is connector-specific. Some destinations use a schema/database, others use a bucket, catalog, or container. Use only the fields and options exposed by the selected destination connector.</Note>
            </section>

            <section id="monitor" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="11">Run and monitor a pipeline</SectionHeading>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
                <li>Open <Link className="font-semibold underline" href="/pipelines">Pipelines</Link> and locate the pipeline.</li>
                <li>Choose <b>Run now</b> to start a manual execution, or wait for its configured schedule.</li>
                <li>Open <Link className="font-semibold underline" href="/activity">Activity</Link> to review job status, start/end time, duration, and metrics returned by the execution service.</li>
                <li>Open the job details/logs when a run fails. Identify whether the failure occurred during source access, discovery, reading, writing, or destination commit.</li>
                <li>Verify the result independently in the destination system using a query or object listing.</li>
              </ol>
              <div className="grid gap-3 sm:grid-cols-2">
                <Note><b>Rows and bytes:</b> displayed only when the upstream job API reports them. Missing metrics are not fabricated.</Note>
                <Note><b>Success status:</b> confirm the destination contents and expected row counts; a green job state alone is not a substitute for data validation.</Note>
              </div>
            </section>

            <section id="security" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="12">Security best practices</SectionHeading>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-6">
                <li>Use separate, least-privilege credentials for each source and destination.</li>
                <li>Prefer TLS for database and API connections. Validate certificates rather than disabling verification.</li>
                <li>Use workload identity, IAM roles, managed identities, or short-lived tokens where supported instead of long-lived static keys.</li>
                <li>Never commit connector secrets, service credentials, or environment files to source control. Do not paste secrets into issue reports or screenshots.</li>
                <li>Keep the application encryption key stable and securely backed up. Rotating it without re-encrypting stored values can make existing encrypted credentials unreadable.</li>
                <li>Restrict network access to the execution workers and destination systems to the minimum required endpoints.</li>
                <li>Review workspace membership and permissions before sharing projects or pipeline access.</li>
              </ul>
              <Note>ArcticShift encrypts stored service credentials server-side. This does not remove the need to protect the original database credentials, restrict worker network access, and apply the authorization model of each connected provider.</Note>
            </section>

            <section id="troubleshooting" className="surface scroll-mt-24 space-y-4 p-5 sm:p-7">
              <SectionHeading number="13">Troubleshooting</SectionHeading>
              <div className="space-y-4">
                {[{ q: 'The service installation test fails', a: 'Check the service base URL, workspace identifier, API credentials, deployment type, outbound network access, and whether the service is healthy. This test does not test database credentials.' }, { q: 'Connector creation rejects the JSON', a: 'Validate JSON syntax first. Then compare field names, value types, required fields, and authentication structure with the exact connector version specification. Remove unsupported keys and replace all placeholders.' }, { q: 'Stream discovery returns no streams', a: 'Check source permissions, selected database/schema, connector type and version, service installation/workspace compatibility, and source reachability. Confirm that the source connector supports discovery for the configured resource.' }, { q: 'A stream is missing after discovery', a: 'Confirm that the source account can list the relevant schema/table or API resource. Refresh discovery after schema or permission changes and inspect connector logs for skipped or inaccessible resources.' }, { q: 'The pipeline fails during writing', a: 'Check destination permissions, namespace existence, supported data types, schema constraints, destination capacity, and whether the selected sync mode is supported.' }, { q: 'A run is slow or repeatedly times out', a: 'Review source query performance, API rate limits, network latency, worker resources, batch settings supported by the connector, and destination write throughput.' }, { q: 'The destination contains duplicates', a: 'Check whether the selected mode appends records, whether incremental state/cursor is configured correctly, and whether the destination supports deduplication for that stream. Validate primary-key assumptions.' }].map(item => <details key={item.q} className="rounded-lg border p-4" style={{ borderColor: 'var(--line)' }}><summary className="cursor-pointer text-sm font-semibold">{item.q}</summary><p className="mt-3 text-sm leading-6 muted">{item.a}</p></details>)}
              </div>
            </section>

            <section className="rounded-xl border p-5 sm:p-7" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
              <h2 className="text-lg font-bold">External technical references</h2>
              <p className="mt-2 text-sm leading-6 muted">ArcticShift uses an external execution service and connector implementations. Consult the documentation for the exact connector and version you have installed; upstream examples are references, not a guarantee that every field is accepted by ArcticShift's configured service.</p>
              <ul className="mt-4 space-y-2 text-sm">
                <li><a className="inline-flex items-center gap-2 font-semibold underline" href="https://docs.airbyte.com/integrations" target="_blank" rel="noreferrer">Connector catalog <ArrowUpRight size={13} /></a></li>
                <li><a className="inline-flex items-center gap-2 font-semibold underline" href="https://docs.airbyte.com/platform/using-airbyte/getting-started/set-up-a-connection" target="_blank" rel="noreferrer">Connections and streams <ArrowUpRight size={13} /></a></li>
                <li><a className="inline-flex items-center gap-2 font-semibold underline" href="https://docs.airbyte.com/platform/using-airbyte/configuring-schema" target="_blank" rel="noreferrer">Configuring schemas and streams <ArrowUpRight size={13} /></a></li>
                <li><a className="inline-flex items-center gap-2 font-semibold underline" href="https://docs.airbyte.com/platform/connector-specification-reference" target="_blank" rel="noreferrer">Connector specification reference <ArrowUpRight size={13} /></a></li>
              </ul>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
