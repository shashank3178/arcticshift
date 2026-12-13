import Link from 'next/link';
import { ArrowRight, ExternalLink, Layers3 } from 'lucide-react';
import PublicNavbar from '@/components/PublicNavbar';
import RevealOnScroll from '@/components/RevealOnScroll';

export const metadata = {
  title: 'Connectors | ArcticShift',
  description: 'Explore the database, warehouse, and cloud storage connectors available in ArcticShift, with setup guidance and Airbyte documentation.',
};

const connectors = [
  { name: 'PostgreSQL', category: 'Database', logo: 'postgresql', color: '#4169e1', description: 'Replicate relational tables and views from PostgreSQL into your target system, or load data into PostgreSQL.', use: 'Transactional databases, application data, and operational reporting.', source: 'https://docs.airbyte.com/integrations/sources/postgres', destination: 'https://docs.airbyte.com/integrations/destinations/postgres', docsLabel: 'Postgres connector docs', directions: ['Source', 'Destination'] },
  { name: 'MySQL', category: 'Database', logo: 'mysql', color: '#4479a1', description: 'Move MySQL table data into analytics platforms and supported databases with configurable sync modes.', use: 'Application databases, commerce systems, and reporting replicas.', source: 'https://docs.airbyte.com/integrations/sources/mysql', destination: 'https://docs.airbyte.com/integrations/destinations/mysql', docsLabel: 'MySQL connector docs', directions: ['Source', 'Destination'] },
  { name: 'Microsoft SQL Server', category: 'Database', logo: 'microsoftsqlserver', color: '#cc2927', description: 'Connect SQL Server databases for structured replication and downstream analytics workflows.', use: 'Enterprise application databases and Microsoft data estates.', source: 'https://docs.airbyte.com/integrations/sources/mssql', destination: 'https://docs.airbyte.com/integrations/destinations/mssql', docsLabel: 'SQL Server connector docs', directions: ['Source', 'Destination'] },
  { name: 'Oracle', category: 'Database', logo: 'oracle', color: '#f80000', description: 'Connect Oracle database workloads and move selected relational data through an Airbyte-managed sync.', use: 'Enterprise systems, ERP data, and legacy database modernization.', source: 'https://docs.airbyte.com/integrations/sources/oracle', destination: 'https://docs.airbyte.com/integrations/destinations/oracle', docsLabel: 'Oracle connector docs', directions: ['Source', 'Destination'] },
  { name: 'MongoDB', category: 'Database', logo: 'mongodb', color: '#47a248', description: 'Replicate document collections into destinations for analytics, consolidation, and downstream processing.', use: 'Document databases, product data, and application event collections.', source: 'https://docs.airbyte.com/integrations/sources/mongodb', destination: 'https://docs.airbyte.com/integrations/destinations/mongodb', docsLabel: 'MongoDB connector docs', directions: ['Source', 'Destination'] },
  { name: 'Google BigQuery', category: 'Warehouse', logo: 'googlebigquery', color: '#4285f4', description: 'Read from or load data into BigQuery datasets for scalable analytical workloads.', use: 'Cloud analytics, business intelligence, and large-scale SQL analysis.', source: 'https://docs.airbyte.com/integrations/sources/bigquery', destination: 'https://docs.airbyte.com/integrations/destinations/bigquery', docsLabel: 'BigQuery connector docs', directions: ['Source', 'Destination'] },
  { name: 'Snowflake', category: 'Warehouse', logo: 'snowflake', color: '#29b5e8', description: 'Move data into Snowflake or use supported Snowflake source replication for centralized analytics.', use: 'Cloud data warehousing, governed analytics, and cross-team data sharing.', source: 'https://docs.airbyte.com/integrations/sources/snowflake', destination: 'https://docs.airbyte.com/integrations/destinations/snowflake', docsLabel: 'Snowflake connector docs', directions: ['Source', 'Destination'] },
  { name: 'Amazon Redshift', category: 'Warehouse', logo: 'amazonredshift', color: '#8c4fff', description: 'Connect Redshift warehouse workloads and replicate supported tables for analytical use.', use: 'AWS-native data warehouses and BI workloads.', source: 'https://docs.airbyte.com/integrations/sources/redshift', destination: 'https://docs.airbyte.com/integrations/destinations/redshift', docsLabel: 'Redshift connector docs', directions: ['Source', 'Destination'] },
  { name: 'Databricks', category: 'Warehouse', logo: 'databricks', color: '#ff3621', description: 'Load data into Databricks lakehouse destinations for SQL analytics and data engineering workflows.', use: 'Lakehouse architectures, Delta tables, and analytics engineering.', destination: 'https://docs.airbyte.com/integrations/destinations/databricks', docsLabel: 'Databricks connector docs', directions: ['Destination'] },
  { name: 'Amazon S3', category: 'Cloud storage', logo: 'amazons3', color: '#569a31', description: 'Use S3 as a file/object storage source or destination for data lake and batch transfer workflows.', use: 'Object storage, data lakes, exports, and file-based exchange.', source: 'https://docs.airbyte.com/integrations/sources/s3', destination: 'https://docs.airbyte.com/integrations/destinations/s3', docsLabel: 'Amazon S3 connector docs', directions: ['Source', 'Destination'] },
  { name: 'Azure Blob Storage', category: 'Cloud storage', logo: 'azureblobstorage', color: '#0078d4', description: 'Connect Azure Blob containers for file-based ingestion and cloud storage delivery.', use: 'Azure data lakes, archival data, and file exchange.', source: 'https://docs.airbyte.com/integrations/sources/azure-blob-storage', destination: 'https://docs.airbyte.com/integrations/destinations/azure-blob-storage', docsLabel: 'Azure Blob Storage docs', directions: ['Source', 'Destination'] },
  { name: 'Google Cloud Storage', category: 'Cloud storage', logo: 'googlecloudstorage', color: '#4285f4', description: 'Move supported file-based data through Google Cloud Storage buckets as a source or destination.', use: 'GCP data lakes, batch exports, and cloud-native file storage.', source: 'https://docs.airbyte.com/integrations/sources/gcs', destination: 'https://docs.airbyte.com/integrations/destinations/gcs', docsLabel: 'Google Cloud Storage docs', directions: ['Source', 'Destination'] },
];

const groups = ['Database', 'Warehouse', 'Cloud storage'];

function ConnectorLogo({ logo, name, color }: { logo: string; name: string; color: string }) {
  return <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
    <img src={'https://cdn.simpleicons.org/' + logo + '/' + color.replace('#', '')} alt={name + ' logo'} loading="lazy" className="h-full w-full object-contain" />
  </div>;
}

function MigrationFlow() {
  return <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-[#0b1424] px-5 py-10 text-white shadow-[0_28px_80px_-40px_rgba(15,23,42,.65)] sm:px-8 lg:px-12">
    <div className="pointer-events-none absolute inset-0 opacity-50" style={{ backgroundImage: 'radial-gradient(circle at 50% 45%, rgba(43,119,255,.22), transparent 38%), linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)', backgroundSize: 'auto, 34px 34px, 34px 34px' }} />
    <div className="relative mx-auto max-w-5xl">
      <div className="text-center"><div className="text-[10px] font-bold tracking-[.24em] text-cyan-300">THE ARCTICSHIFT DATA PATH</div><h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">One clear path from source to destination.</h2><p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-300">Watch data move through the orchestration layer. The animation is illustrative; actual transfers run through your connected Airbyte installation.</p></div>
      <div className="relative mt-10 grid items-center gap-5 md:grid-cols-[1fr_1.15fr_1fr] md:gap-8">
        <div className="relative z-10 flex min-h-[150px] flex-col items-center justify-center rounded-2xl border border-white/15 bg-white/[.06] p-5 backdrop-blur">
          <div className="flex -space-x-2">
            {['postgresql','mysql','mongodb'].map((logo) => <div key={logo} className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-600 bg-white p-2"><img src={'https://cdn.simpleicons.org/' + logo} alt="" className="h-full w-full object-contain" /></div>)}
          </div>
          <div className="mt-4 text-xs font-bold tracking-[.18em] text-slate-300">SOURCE SYSTEMS</div><div className="mt-1 text-sm text-white">Databases &amp; files</div>
        </div>
        <div className="relative z-10 flex min-h-[174px] flex-col items-center justify-center rounded-2xl border border-cyan-300/40 bg-[#111f36] p-5 shadow-[0_0_45px_rgba(34,211,238,.12)]">
          <div className="flex h-[72px] w-[72px] items-center justify-center rounded-2xl border border-white/10 bg-white shadow-lg"><img src="/arcticshift-logos-svg/arcticshift-icon-color.svg" alt="ArcticShift symbol" className="h-14 w-14 object-contain" /></div>
          <div className="mt-3 text-sm font-bold tracking-[.2em] text-white">ARCTICSHIFT</div><div className="mt-1 text-[10px] tracking-widest text-cyan-200">ORCHESTRATE · OBSERVE</div>
        </div>
        <div className="relative z-10 flex min-h-[150px] flex-col items-center justify-center rounded-2xl border border-white/15 bg-white/[.06] p-5 backdrop-blur">
          <div className="grid grid-cols-3 gap-2">
            {['snowflake','googlebigquery','databricks'].map((logo) => <div key={logo} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-600 bg-white p-2"><img src={'https://cdn.simpleicons.org/' + logo} alt="" className="h-full w-full object-contain" /></div>)}
          </div>
          <div className="mt-4 text-xs font-bold tracking-[.18em] text-slate-300">DESTINATIONS</div><div className="mt-1 text-sm text-white">Warehouses &amp; lakes</div>
        </div>
        <svg aria-hidden="true" viewBox="0 0 1000 210" preserveAspectRatio="none" className="connector-flow-illustration pointer-events-none absolute inset-0 z-0 hidden h-full w-full md:block">
          <defs><linearGradient id="migration-flow-gradient"><stop offset="0" stopColor="#60a5fa"/><stop offset=".5" stopColor="#67e8f9"/><stop offset="1" stopColor="#a78bfa"/></linearGradient></defs>
          <path d="M 285 105 L 390 105" stroke="url(#migration-flow-gradient)" strokeWidth="2" opacity=".7" fill="none"/><path d="M 610 105 L 715 105" stroke="url(#migration-flow-gradient)" strokeWidth="2" opacity=".7" fill="none"/>
          <circle r="4" fill="#67e8f9"><animateMotion dur="2.4s" repeatCount="indefinite" path="M 280 105 L 390 105"/></circle>
          <circle r="3" fill="#93c5fd"><animateMotion dur="3.1s" begin="-.8s" repeatCount="indefinite" path="M 160 105 L 420 105"/></circle>
          <circle r="4" fill="#c4b5fd"><animateMotion dur="2.6s" repeatCount="indefinite" path="M 610 105 L 720 105"/></circle>
          <circle r="3" fill="#67e8f9"><animateMotion dur="3.4s" begin="-1.4s" repeatCount="indefinite" path="M 580 105 L 840 105"/></circle>
        </svg>
        <div className="pointer-events-none absolute left-[25%] right-[25%] top-1/2 hidden h-px bg-gradient-to-r from-blue-400/0 via-cyan-300/40 to-violet-400/0 md:block" />
      </div>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3 text-[10px] font-semibold tracking-[.16em] text-slate-400"><span className="rounded-full border border-white/10 px-3 py-2">DISCOVER</span><ArrowRight size={13} className="text-cyan-300"/><span className="rounded-full border border-white/10 px-3 py-2">TRANSFER</span><ArrowRight size={13} className="text-cyan-300"/><span className="rounded-full border border-white/10 px-3 py-2">OBSERVE</span></div>
    </div>
  </section>;
}

export default function ConnectorsPage() {
  return <main className="min-h-screen bg-[#f7f7f8] pt-[68px] text-[#17171b]">
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#080d17] text-white shadow-lg">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-5 lg:px-8">
        <Link href="/" aria-label="ArcticShift home"><img src="/arcticshift-logos-svg/arcticshift-inverse.svg" alt="ArcticShift" className="h-10 w-auto max-w-[190px] object-contain" /></Link>
        <nav className="flex items-center gap-4 text-xs font-semibold"><Link href="/" className="hidden text-white/75 hover:text-white sm:inline">Home</Link><Link href="/docs" className="hidden text-white/75 hover:text-white sm:inline">Documentation</Link><Link href="/auth/login?returnTo=/dashboard" className="bg-white px-4 py-2.5 text-slate-950 transition hover:bg-cyan-100">Open workspace <ArrowUpRight size={13} className="ml-1 inline"/></Link></nav>
      </div>
    </header>
    <div className="mx-auto max-w-7xl px-5 pb-12 pt-14 lg:px-8 lg:pt-20">
      <section className="mx-auto max-w-3xl text-center"><div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-[10px] font-bold tracking-[.17em] text-blue-800"><Layers3 size={13}/> ARCTICSHIFT CONNECTOR CATALOG</div><h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-[-.055em] text-slate-950 sm:text-5xl lg:text-6xl">Connect the systems that move your business.</h1><p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">Explore the databases, warehouses, and cloud storage platforms included in ArcticShift’s current connector catalog. Each integration is powered by the connector available in your linked Airbyte deployment. Exact connector availability and supported roles can vary by Airbyte version and deployment.</p></section>
      <RevealOnScroll><div className="mt-12"><MigrationFlow/></div></RevealOnScroll>
      <section className="mt-16"><div className="flex flex-wrap items-end justify-between gap-4"><div><div className="text-[10px] font-bold tracking-[.2em] text-blue-700">SUPPORTED PLATFORMS</div><h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Explore connectors</h2><p className="mt-2 text-sm text-slate-500">12 integrations across 3 categories. Source/destination roles are shown per connector.</p></div><Link href="/auth/login?returnTo=/integrations" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900">Configure a connection <ArrowRight size={15}/></Link></div>
        <div className="mt-8 space-y-12">{groups.map((group, groupIndex) => <RevealOnScroll key={group} delay={groupIndex * 70}><div><div className="mb-4 flex items-center gap-3"><h3 className="text-sm font-bold tracking-[.12em] text-slate-500">{group.toUpperCase()}</h3><div className="h-px flex-1 bg-slate-200"/></div><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{connectors.filter(connector => connector.category === group).map((connector, connectorIndex) => <RevealOnScroll key={connector.name} delay={connectorIndex * 65}><article className="flex min-h-[275px] flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_-24px_rgba(15,23,42,.3)]"><div className="flex items-start justify-between gap-3"><ConnectorLogo logo={connector.logo} name={connector.name} color={connector.color}/><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-bold tracking-wider text-slate-500">AIRBYTE CONNECTOR</span></div><h4 className="mt-4 text-lg font-semibold tracking-tight text-slate-950">{connector.name}</h4><p className="mt-2 text-xs leading-5 text-slate-600">{connector.description}</p><div className="mt-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Common use:</span> {connector.use}</div><div className="mt-3 flex flex-wrap gap-1.5">{connector.directions.map(direction => <span key={direction} className="rounded-full bg-blue-50 px-2 py-1 text-[9px] font-semibold text-blue-800">{direction}</span>)}</div><div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">{connector.source && <a href={connector.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700">Source docs <ExternalLink size={11}/></a>}<a href={connector.destination} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700">Destination docs <ExternalLink size={11}/></a></div></article></RevealOnScroll>)}</div></div></RevealOnScroll>)}</div>
      </section>
      <footer className="mt-12 border-t border-[#dedee2] pt-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><Link href="/" aria-label="ArcticShift home" className="inline-flex items-center"><img src="/arcticshift-horizontal-color.svg" alt="ArcticShift" width="108" height="28" /></Link><nav aria-label="Footer" className="flex items-center gap-5 text-[11px] text-[#777780]"><Link href="/docs" className="inline-flex items-center gap-1 hover:text-[#17171b]">Documentation <ExternalLink size={11}/></Link><a href="https://docs.airbyte.com/integrations" target="_blank" rel="noreferrer" className="hover:text-[#17171b]">Airbyte connector library</a><span>© {new Date().getFullYear()} ArcticShift</span></nav></div></footer>
    </div>
  </main>;
}
