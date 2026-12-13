import Link from 'next/link';
import { ArrowRight, ExternalLink } from 'lucide-react';
import PublicNavbar from '@/components/PublicNavbar';
import RevealOnScroll from '@/components/RevealOnScroll';
import { BRAND_MARKS } from '@/components/ArcticShiftVortex/brandMarks';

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
  { name: 'Azure Blob Storage', category: 'Cloud storage', logo: 'microsoftazure', color: '#0078d4', description: 'Connect Azure Blob containers for file-based ingestion and cloud storage delivery.', use: 'Azure data lakes, archival data, and file exchange.', source: 'https://docs.airbyte.com/integrations/sources/azure-blob-storage', destination: 'https://docs.airbyte.com/integrations/destinations/azure-blob-storage', docsLabel: 'Azure Blob Storage docs', directions: ['Source', 'Destination'] },
  { name: 'Google Cloud Storage', category: 'Cloud storage', logo: 'googlecloudstorage', color: '#4285f4', description: 'Move supported file-based data through Google Cloud Storage buckets as a source or destination.', use: 'GCP data lakes, batch exports, and cloud-native file storage.', source: 'https://docs.airbyte.com/integrations/sources/gcs', destination: 'https://docs.airbyte.com/integrations/destinations/gcs', docsLabel: 'Google Cloud Storage docs', directions: ['Source', 'Destination'] },
];

const groups = ['Database', 'Warehouse', 'Cloud storage'];

function ConnectorLogo({ logo, name, color, size = 'md' }: { logo: string; name: string; color: string; size?: 'sm' | 'md' }) {
  const mark = logo ? BRAND_MARKS[logo] : undefined;
  const dimension = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  return <span className={`flex shrink-0 items-center justify-center ${dimension}`} aria-label={name}>
    {mark ? <svg viewBox="0 0 24 24" role="img" aria-label={name} className="h-full w-full" fill={color}><path d={mark.path}/></svg> : <img src={'https://cdn.simpleicons.org/' + logo + '/' + color.replace('#', '')} alt={name} loading="lazy" className="h-full w-full object-contain" />}
  </span>;
}

const flowSources = [
  { name: 'PostgreSQL', logo: 'postgresql', color: '#4169e1' },
  { name: 'MySQL', logo: 'mysql', color: '#00758f' },
  { name: 'MongoDB', logo: 'mongodb', color: '#47a248' },
];
const flowDestinations = [
  { name: 'Snowflake', logo: 'snowflake', color: '#29b5e8' },
  { name: 'BigQuery', logo: 'googlebigquery', color: '#4285f4' },
  { name: 'Databricks', logo: 'databricks', color: '#ff3621' },
];
const flowColors = ['#4778e8', '#159c9a', '#e05b55'];

function FlowEndpoint({ name, logo, color }: { name: string; logo: string; color: string }) {
  return <div className="relative z-10 flex h-[58px] w-fit max-w-full items-center gap-2.5 rounded-xl border border-white/90 bg-gradient-to-br from-white/95 via-white/80 to-[#e9e9f5]/75 px-3 shadow-[0_10px_24px_-15px_rgba(39,35,83,.38),inset_0_1px_0_rgba(255,255,255,.98),inset_0_-1px_0_rgba(122,113,164,.10)] backdrop-blur-xl">
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/90 bg-white/80 shadow-[inset_0_1px_2px_rgba(255,255,255,.9),0_2px_5px_rgba(35,32,66,.06)]"><ConnectorLogo logo={logo} name={name} color={color} size="sm"/></span>
    <span className="whitespace-nowrap text-left text-xs font-semibold leading-5 text-[#30303b] sm:text-[13px]">{name}</span>
  </div>;
}

function MigrationFlow() {
  return <section aria-label="ArcticShift migration architecture" className="relative overflow-hidden rounded-[22px] border border-[#d8d5e7] bg-[#eeedf5] px-4 py-6 text-[#181824] shadow-[0_24px_70px_-45px_rgba(39,35,83,.35)] sm:px-7 sm:py-8 lg:px-9">
    <div className="pointer-events-none absolute inset-0 opacity-60" style={{backgroundImage:'radial-gradient(circle at 50% 48%, rgba(124,103,220,.12), transparent 40%), linear-gradient(rgba(98,88,145,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(98,88,145,.035) 1px, transparent 1px)',backgroundSize:'auto, 28px 28px, 28px 28px'}}/>
    <div className="relative mx-auto max-w-[1120px]">
      <div className="mx-auto mb-5 flex w-fit items-center gap-3 rounded-full border border-white/90 bg-gradient-to-br from-white/95 to-[#efedfa]/85 px-4 py-2 shadow-[0_8px_22px_-14px_rgba(39,35,83,.4),inset_0_1px_0_white] backdrop-blur-xl">
        <img src="https://cdn.simpleicons.org/airbyte/7767C8" alt="Airbyte" className="h-5 w-5 object-contain"/>
        <span className="text-xs font-semibold tracking-tight text-[#29263d]">Airbyte Cloud / Self-Managed</span>
        <span className="hidden rounded-full bg-[#f0edfb] px-2 py-1 font-mono text-[9px] font-semibold tracking-wider text-[#7565c4] sm:inline">CONTROL PLANE</span>
      </div>
      <div className="relative grid items-center gap-5 lg:min-h-[330px] lg:grid-cols-[minmax(0,1fr)_210px_minmax(0,1fr)] lg:gap-8">
        <div className="relative z-10 flex flex-col items-start gap-5 lg:gap-7">
          {flowSources.map(item => <FlowEndpoint key={item.name} {...item}/>)}
        </div>
        <div className="relative z-10 order-first flex min-h-[170px] flex-col items-center justify-center rounded-[22px] border border-white/90 bg-gradient-to-br from-white/85 via-white/65 to-[#e7e3f7]/80 px-4 py-5 text-center shadow-[0_22px_42px_-25px_rgba(48,40,100,.42),inset_0_1px_0_rgba(255,255,255,.98),inset_0_-2px_0_rgba(118,105,172,.12)] backdrop-blur-2xl lg:order-none lg:min-h-[210px] lg:transform lg:translate-y-0">
          <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent"/>
          <div className="flex h-[76px] w-[76px] items-center justify-center rounded-full border border-white bg-gradient-to-br from-white to-[#eeebfa] p-4 shadow-[0_10px_25px_-12px_rgba(118,101,200,.45),inset_0_1px_0_white]">
            <img src="/arcticshift-icon-color.svg" alt="ArcticShift" className="h-full w-full object-contain"/>
          </div>
          <div className="mt-3 text-lg font-extrabold tracking-tight text-[#17152a]">ArcticShift</div>
          <div className="mt-1 font-mono text-[9px] font-bold tracking-[.16em] text-[#6657a5]">ORCHESTRATION</div>
          <p className="mt-2 max-w-[180px] text-[11px] leading-4 text-[#666477]">Configure and observe migrations while Airbyte executes each sync.</p>
        </div>
        <div className="relative z-10 flex flex-col items-end gap-5 lg:gap-7">
          {flowDestinations.map(item => <FlowEndpoint key={item.name} {...item}/>)}
        </div>
        <svg aria-hidden="true" viewBox="0 0 1000 330" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full lg:block">
          <defs>
            {flowColors.map((color,index) => <linearGradient key={color} id={'migration-gradient-'+index} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={color} stopOpacity=".3"/><stop offset=".5" stopColor={color}/><stop offset="1" stopColor={color} stopOpacity=".75"/></linearGradient>)}
            <filter id="migration-fiber-glow" x="-30%" y="-150%" width="160%" height="400%"><feGaussianBlur stdDeviation="4"/></filter>
          </defs>
          {flowColors.map((color,index) => {
            const y = 55 + index * 110;
            const left = 'M 285 '+y+' C 330 '+y+' 355 165 405 165';
            const right = 'M 595 165 C 645 165 670 '+y+' 715 '+y;
            return <g key={color}>
              {[left,right].map((d,part) => <g key={part}>
                <path d={d} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" opacity=".16" filter="url(#migration-fiber-glow)"/>
                <path d={d} fill="none" stroke={'url(#migration-gradient-'+index+')'} strokeWidth="2.5" strokeLinecap="round" opacity=".9"/>
                <path d={d} fill="none" stroke="#fff" strokeWidth="1.15" strokeLinecap="round" strokeDasharray="2 18" opacity=".95">
                  <animate attributeName="stroke-dashoffset" from={part===0?'0':'-20'} to={part===0?'-80':'-100'} dur={(2.4+index*.25)+'s'} repeatCount="indefinite"/>
                </path>
                <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray="34 180" opacity=".8">
                  <animate attributeName="stroke-dashoffset" from={part===0?'0':'-34'} to="-214" dur={(3.2+index*.3)+'s'} repeatCount="indefinite"/>
                </path>
              </g>)}
            </g>;
          })}
        </svg>
      </div>
      <p className="mt-5 text-center text-[10px] leading-5 text-[#777483]">Illustrative migration routes · Airbyte handles data movement; ArcticShift coordinates and observes the workflow.</p>
    </div>
  </section>;
}

export default function ConnectorsPage() {
  return <main className="min-h-screen bg-[#f7f7f8] pt-[68px] text-[#17171b]">
    <PublicNavbar active="connectors" />
    <div className="mx-auto max-w-7xl px-5 pb-12 pt-14 lg:px-8 lg:pt-20">
      <section className="mx-auto max-w-3xl text-center"><h1 className="mt-6 text-4xl font-bold leading-[1.08] tracking-[-.055em] text-gray-950 sm:text-5xl lg:text-6xl">Move data, <span className="text-blue-900">not complexity.</span></h1><p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">Connect the systems you already use and move data with clarity. Explore the databases, warehouses, and cloud storage platforms available through your linked Airbyte deployment.</p></section>
      <RevealOnScroll><div className="mt-12"><MigrationFlow/></div></RevealOnScroll>
      <RevealOnScroll><section className="mx-auto mt-16 max-w-6xl border-y border-[#e2e0e9] py-9 sm:py-11">
        <div className="mb-7 max-w-2xl"><div className="text-[10px] font-bold tracking-[.2em] text-[#7565c4]">THE ARCTICSHIFT WORKFLOW</div><h2 className="mt-2 text-3xl font-semibold leading-tight tracking-[-.04em] text-[#17171b] sm:text-4xl">From first connection to verified data.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">Bring your endpoints together, configure the data you want to move, and observe the sync through one workspace.</p></div>
        <div className="grid gap-7 sm:grid-cols-3">
          <div><div className="font-mono text-[10px] font-bold tracking-[.16em] text-[#8a83a6]">01 / CONNECT</div><h3 className="mt-2 text-lg font-medium tracking-tight text-[#20212a]">Bring systems together.</h3><p className="mt-1 text-xs leading-5 text-slate-500">Register your Airbyte installation and configure source and destination connections.</p></div>
          <div><div className="font-mono text-[10px] font-bold tracking-[.16em] text-[#8a83a6]">02 / CONFIGURE</div><h3 className="mt-2 text-lg font-medium tracking-tight text-[#20212a]">Choose what moves.</h3><p className="mt-1 text-xs leading-5 text-slate-500">Discover streams, select tables and fields, and define replication behavior.</p></div>
          <div><div className="font-mono text-[10px] font-bold tracking-[.16em] text-[#8a83a6]">03 / OBSERVE</div><h3 className="mt-2 text-lg font-medium tracking-tight text-[#20212a]">See every sync clearly.</h3><p className="mt-1 text-xs leading-5 text-slate-500">Follow job activity and the metrics reported by your connected Airbyte engine.</p></div>
        </div>
      </section></RevealOnScroll>
      <section className="mt-16"><div className="flex flex-wrap items-end justify-between gap-4"><div><div className="text-[10px] font-bold tracking-[.2em] text-blue-700">SUPPORTED PLATFORMS</div><h2 className="mt-2 text-3xl font-semibold tracking-[-.04em] text-[#17171b] sm:text-4xl">Connect data sources. Orchestrate migration pipelines.</h2><p className="mt-2 text-sm text-slate-500">12 integrations across 3 categories. Source/destination roles are shown per connector.</p></div><Link href="/auth/login?returnTo=/integrations" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900">Configure a connection <ArrowRight size={15}/></Link></div>
        <div className="mt-8 space-y-12">{groups.map((group, groupIndex) => <RevealOnScroll key={group} delay={groupIndex * 70}><div><div className="mb-4 flex items-center gap-3"><h3 className="text-sm font-bold tracking-[.12em] text-slate-500">{group.toUpperCase()}</h3><div className="h-px flex-1 bg-slate-200"/></div><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{connectors.filter(connector => connector.category === group).map((connector, connectorIndex) => <RevealOnScroll key={connector.name} delay={connectorIndex * 65}><article className="flex min-h-[275px] flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_-24px_rgba(15,23,42,.3)]"><div className="flex items-start justify-between gap-3"><ConnectorLogo logo={connector.logo} name={connector.name} color={connector.color}/>{group !== 'Cloud storage' && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-bold tracking-wider text-slate-500">AIRBYTE CONNECTOR</span>}</div><h4 className="mt-4 text-lg font-semibold tracking-tight text-slate-950">{connector.name}</h4><p className="mt-2 text-xs leading-5 text-slate-600">{connector.description}</p><div className="mt-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Common use:</span> {connector.use}</div><div className="mt-3 flex flex-wrap gap-1.5">{connector.directions.map(direction => <span key={direction} className="rounded-full bg-blue-50 px-2 py-1 text-[9px] font-semibold text-blue-800">{direction}</span>)}</div><div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">{connector.source && <a href={connector.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700">Source docs <ExternalLink size={11}/></a>}<a href={connector.destination} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700">Destination docs <ExternalLink size={11}/></a></div></article></RevealOnScroll>)}</div></div></RevealOnScroll>)}</div>
      </section>
      <footer className="mt-12 border-t border-[#dedee2] pt-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><Link href="/" aria-label="ArcticShift home" className="inline-flex items-center"><img src="/arcticshift-horizontal-color.svg" alt="ArcticShift" width="108" height="28" /></Link><nav aria-label="Footer" className="flex items-center gap-5 text-[11px] text-[#777780]"><Link href="/docs" className="inline-flex items-center gap-1 hover:text-[#17171b]">Documentation <ExternalLink size={11}/></Link><a href="https://docs.airbyte.com/integrations" target="_blank" rel="noreferrer" className="hover:text-[#17171b]">Airbyte connector library</a><span>© {new Date().getFullYear()} ArcticShift</span></nav></div></footer>
    </div>
  </main>;
}
