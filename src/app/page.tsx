import Link from 'next/link';
import Image from 'next/image';
import { auth0 } from '@/lib/auth0';
import { ArrowRight, ArrowUpRight, Database, Workflow, Activity, ShieldCheck, CheckCircle2, GitBranch, Play, Layers3, Zap } from 'lucide-react';

const capabilities = [
  { icon: Database, eyebrow: '01 / CONNECT', title: 'Bring every data system into view', body: 'Connect PostgreSQL databases, warehouses, and cloud storage through one organized workspace.' },
  { icon: Workflow, eyebrow: '02 / ORCHESTRATE', title: 'Build migrations with intent', body: 'Discover schemas, select streams, choose replication modes, and configure schedules before a sync begins.' },
  { icon: Activity, eyebrow: '03 / OBSERVE', title: 'Know what happened', body: 'Follow pipeline activity, transferred rows and bytes, and job outcomes from one operational surface.' },
];

const platforms = ['POSTGRESQL', 'MYSQL', 'BIGQUERY', 'SNOWFLAKE', 'REDSHIFT', 'DATABRICKS', 'AMAZON S3', 'AZURE BLOB', 'GOOGLE CLOUD'];

function MiniActivity() {
  return <div className="relative flex h-full min-h-[150px] items-center justify-center overflow-hidden bg-[#17171c] bg-cover bg-center p-6 homepage-card-art"><div className="w-full max-w-[330px] border border-white/10 bg-[#222229] p-4 shadow-2xl"><div className="flex items-center justify-between border-b border-white/10 pb-3 text-[10px] text-white/55"><span>PIPELINE / CUSTOMER DATA</span><span className="text-emerald-400">● SYNC COMPLETE</span></div><div className="mt-5 grid grid-cols-3 gap-2">{[['SOURCE', 'PostgreSQL'], ['STREAMS', '12 selected'], ['DESTINATION', 'BigQuery']].map(([k, v]) => <div key={k} className="border border-white/10 bg-white/[.04] p-3"><div className="text-[8px] tracking-widest text-white/40">{k}</div><div className="mt-2 text-[11px] font-semibold text-white">{v}</div></div>)}</div><div className="mt-5 space-y-3">{[['creditscore', '8,420 rows'], ['purchase_history', '11,580 rows']].map(([n, v]) => <div key={n}><div className="flex justify-between text-[10px] text-white/65"><span>{n}</span><span>{v}</span></div><div className="mt-1 h-1.5 bg-white/10"><div className="h-full w-full bg-cyan-400" /></div></div>)}</div></div></div>;
}

function MiniPlatform() {
  return <div className="relative flex h-full min-h-[245px] items-center justify-center overflow-hidden bg-[#17171c] p-6"><div className="grid w-full max-w-[330px] grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#25252d] p-3">{[<Database key="d" />, <GitBranch key="g" />, <Layers3 key="l" />, <Workflow key="w" />, <Zap key="z" />, <Activity key="a" />].map((Icon, i) => <div key={i} className={'flex aspect-square items-center justify-center rounded-lg border border-white/5 ' + (i === 4 ? 'bg-cyan-400 text-[#101116]' : 'bg-white/[.07] text-white/65')}><span>{Icon}</span></div>)}</div><div className="absolute bottom-5 right-5 border border-white/10 bg-[#303039] px-3 py-2 text-[9px] tracking-widest text-cyan-200">SOURCE → DESTINATION</div></div>;
}

export default async function Home() {
  const session = await auth0.getSession();
  const workspaceHref = session?.user ? '/dashboard' : '/auth/login?returnTo=/dashboard';
  return <main className="min-h-screen overflow-hidden bg-[#f7f7f8] pt-[68px] text-[#17171b]">
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-black shadow-[0_4px_18px_rgba(0,0,0,.28)]">
      <div className="mx-auto flex h-[68px] max-w-[1500px] items-center justify-between gap-6 px-5 lg:px-8">
        <Link href="/" aria-label="ArcticShift home" className="flex shrink-0 items-center"><img src="https://res.cloudinary.com/ddtqsfyj/image/upload/v1796382766/arcticshift-inverse-2048.png" alt="ArcticShift" className="h-18 w-auto max-w-[205px] object-contain" /></Link>
        <div className="flex shrink-0 items-center gap-4 text-[12px] font-semibold"><Link href="/docs" target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 text-white/80 transition hover:text-white sm:inline-flex">Documentation <ArrowUpRight size={12} /></Link><Link href="/auth/login?returnTo=/dashboard" className="hidden text-white/80 transition hover:text-white sm:inline">Sign in</Link><Link href={workspaceHref} className="bg-white px-4 py-2.5 text-[#111116] transition hover:bg-cyan-100">Open workspace <ArrowUpRight size={13} className="ml-1 inline" /></Link></div>
      </div>
    </header>

    <section className="relative isolate min-h-[calc(100svh-68px)] overflow-hidden bg-black text-white">
      <div className="absolute inset-0 -z-30 bg-cover bg-center" style={{ backgroundImage: "url('/images/arcticshift-hero-bg.jpg')" }} />
      <div className="absolute inset-0 -z-20 bg-black/90" />
      <div className="absolute inset-0 -z-10 opacity-30" style={{ backgroundImage: "radial-gradient(ellipse at 50% 42%, transparent 0%, rgba(0,0,0,.45) 65%, #000 100%), linear-gradient(rgba(255,255,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.07) 1px, transparent 1px)", backgroundSize: "100% 100%, 112px 112px, 112px 112px" }} />
      <div className="pointer-events-none absolute inset-y-[68px] left-1/2 hidden w-[min(670px,90vw)] -translate-x-1/2 border-x border-white/[.09] md:block" />
      <div className="relative mx-auto min-h-[calc(100svh-68px)] max-w-[1500px] px-5 pb-20 pt-12 sm:pt-14 lg:px-8 lg:pt-14">
        <div className="mx-auto w-full max-w-[670px] md:ml-[24%] md:mr-0">
          <h1 className="max-w-[780px] text-[clamp(3rem,5.25vw,5.4rem)] font-semibold leading-[.99] tracking-[-.065em] text-white">Move data with confidence. <span className="text-white/55">From source to production.</span></h1>
          <p className="mt-5 max-w-[500px] text-[15px] leading-[1.6] text-white/65 sm:text-[17px]">The data integration control plane to connect, orchestrate, and monitor every pipeline across your organization.</p>
          <Link href={workspaceHref} className="mt-6 flex h-[46px] w-[225px] items-center justify-between bg-gradient-to-r from-orange-500/80 to-fuchsia-700/80 px-4 text-[12px] font-bold text-white transition hover:brightness-110">Start building with ArcticShift <ArrowRight size={15} /></Link>
        </div>
        <div className="absolute bottom-10 left-5 hidden -rotate-90 origin-bottom-left text-[8px] font-semibold tracking-[.25em] text-white/30 lg:block">DATA IN MOTION</div>
      </div>
      <div className="absolute bottom-0 inset-x-0 border-t border-white/15 bg-transparent py-4">
        <div className="platform-marquee"><div className="platform-track">{[...platforms, ...platforms].map((p, i) => <span key={i} className="platform-word">{p}</span>)}</div></div>
      </div>
    </section>


    <section className="relative isolate w-full overflow-hidden bg-white px-6 pb-12 pt-16 text-center sm:pt-20">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-[clamp(2rem,4vw,3.6rem)] font-semibold leading-[1.08] tracking-[-0.055em] text-gray-950">Migrate smarter.
          <span className="text-blue-900"> Not harder.</span></h1>
        <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-gray-500 sm:text-base">
          Connect data sources, orchestrate migration pipelines, and transfer
          data seamlessly through one unified platform.</p>
      </div>
      <div className="relative left-1/2 mt-14 w-screen -translate-x-1/2">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-8">
          <div className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-[0_20px_70px_-30px_rgba(15,23,42,0.18)]">
            <img src="/images/arcticshift-flow-banner.png" alt="ArcticShift data migration workflow" className="block h-auto w-full" />
          </div>
        </div>
      </div>
    </section>


    <section id="platform" className="relative overflow-hidden bg-cover bg-center px-5 py-16 text-white lg:px-8 lg:py-20">
      <div className="pointer-events-none absolute -right-32 top-10 h-96 w-96 rounded-full bg-cyan-300/10 blur-3xl" />
      <div className="relative mx-auto max-w-7xl">
        <div className="max-w-2xl"><h2 className="mt-4 text-3xl font-semibold tracking-[-.045em] text-black sm:text-4xl">Everything around the sync, in one place.</h2><p className="mt-4 max-w-xl text-[15px] leading-7 text-black/65">Coordinate connections, control pipeline configuration, and understand every run — from initial discovery through ongoing replication. ArcticShift gives teams one operational view of the systems and jobs moving their data.</p></div>
        <div className="mt-9 grid gap-4 md:grid-cols-3">
          <article className="group overflow-hidden border border-white/15 bg-[#11151f]/85 text-white shadow-[0_12px_36px_rgba(0,0,0,.22)]" style={{ backgroundImage: "linear-gradient(rgba(7,9,15,.86), rgba(7,9,15,.90)), url(/images/arcticshift-hero-bg.jpg)" }}><div className="h-[130px] overflow-hidden"><MiniActivity /></div><div className="p-5"><div className="text-[9px] font-semibold tracking-[.2em] text-white/50">PIPELINE ORCHESTRATION</div><h3 className="mt-3 max-w-lg text-lg font-semibold leading-tight tracking-[-.035em]">Define how data moves from source to destination.</h3><p className="mt-2 max-w-xl text-xs leading-5 text-white/65">Configure streams and replication behavior, run pipelines on demand, and inspect every execution with clear metrics.</p><Link href="/docs#pipelines" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-white hover:text-cyan-200">Explore pipeline management <ArrowRight size={15} /></Link></div></article>
          <article className="group overflow-hidden border border-white/15 bg-cover bg-center shadow-[0_8px_30px_rgba(0,0,0,.22)]" style={{ backgroundImage: "linear-gradient(rgba(8,12,22,.78), rgba(8,12,22,.88)), url(/images/arcticshift-hero-bg.jpg)" }}><div className="h-[130px] overflow-hidden"><MiniPlatform /></div><div className="p-4"><div className="text-[9px] font-semibold tracking-[.2em] text-white/50">CONNECTED DATA PLATFORM</div><h3 className="mt-3 max-w-lg text-lg font-semibold leading-tight tracking-[-.035em]">Your data infrastructure, brought into one place.</h3><p className="mt-2 max-w-xl text-xs leading-5 text-white/65">Bring databases, warehouses, and cloud storage into a single workspace with project-scoped connections.</p><Link href="/docs#connectors" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-white hover:text-cyan-200">Explore integrations <ArrowRight size={15} /></Link></div></article>
          <article className="group overflow-hidden border border-white/15 bg-[#111722]/90 shadow-[0_8px_30px_rgba(0,0,0,.22)]"><div className="grid md:grid-cols-[.8fr_1.2fr]"><div className="flex min-h-[210px] items-center justify-center bg-[#182131] p-8"><div className="w-full max-w-sm border border-white/10 bg-[#202b3d] p-5 shadow-sm"><div className="flex items-center gap-2 text-xs font-semibold"><ShieldCheck size={18} className="text-cyan-200" /> SECURITY / GOVERNANCE</div><div className="mt-5 space-y-3">{['Encrypted connection credentials', 'Workspace-scoped access', 'Explicit stream configuration'].map(t => <div key={t} className="flex items-center gap-2 text-[11px] text-white/65"><CheckCircle2 size={14} className="text-emerald-600" />{t}</div>)}</div></div></div><div className="p-5"><div className="text-[9px] font-semibold tracking-[.2em] text-white/50">SECURITY</div><h3 className="mt-3 text-lg font-semibold tracking-[-.035em]">Protection built into the data workflow.</h3><p className="mt-2 max-w-2xl text-xs leading-5 text-white/65">ArcticShift keeps connection secrets server-side and encrypts stored credentials. Workspace-scoped projects and operational visibility help teams understand what is connected and what is running.</p><Link href="/docs#security" target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 text-[13px] font-semibold text-white hover:text-cyan-200">Learn about platform security <ArrowRight size={15} /></Link></div></div></article>
        </div>
      </div>
    </section>

    <section className="border-y border-[#d9d9de] bg-[#ececef] px-5 py-14 lg:px-8"><div className="mx-auto max-w-7xl"><div className="max-w-2xl"><h2 className="mt-4 text-3xl font-semibold tracking-[-.04em] sm:text-4xl">From first connection to verified data.</h2></div><div className="mt-8 grid gap-4 md:grid-cols-3">
      {[
        { n: '01', title: 'Connect', body: 'Register an installation and securely configure your source and destination.', visual: <div className="flex w-full items-center justify-center gap-3"><div className="flex h-14 w-14 flex-col items-center justify-center border border-white/20 bg-white/10"><Database size={22} /><span className="mt-1 text-[8px] tracking-wider">SOURCE</span></div><div className="flex flex-col items-center text-200"><span className="h-px w-8 bg-200" /><ArrowRight size={17} /><span className="h-px w-8 bg-200" /></div><div className="flex h-14 w-14 flex-col items-center justify-center border border-white/20 bg-white/10"><Database size={22} /><span className="mt-1 text-[8px] tracking-wider">TARGET</span></div></div> },
        { n: '02', title: 'Configure', body: 'Discover schemas, select streams, and decide how each table should be replicated.', visual: <div className="w-full max-w-[220px] space-y-2 border border-white/20 bg-black/20 p-3"><div className="flex items-center justify-between text-[9px] text-white/60"><span>AVAILABLE STREAMS</span><span>03 SELECTED</span></div>{['customers', 'orders', 'transactions'].map((name, i) => <div key={name} className="flex items-center gap-2 border border-white/10 bg-white/[.06] px-2 py-1.5 text-[10px]"><CheckCircle2 size={12} className={i === 2 ? 'text-white/35' : 'text-cyan-200'} />{name}<span className="ml-auto text-white/40">{i === 2 ? 'Optional' : 'Selected'}</span></div>)}</div> },
        { n: '03', title: 'Run and observe', body: 'Start the sync, inspect job metrics, and schedule ongoing data movement.', visual: <div className="w-full max-w-[220px] border border-white/20 bg-black/20 p-3"><div className="flex items-center justify-between text-[9px] text-white/65"><span>PIPELINE STATUS</span><span className="text-emerald-300">RUNNING</span></div><div className="mt-3 flex h-10 items-end gap-1">{[25, 42, 34, 68, 53, 82, 65, 100, 78, 92].map((h, i) => <span key={i} className="flex-1 bg-cyan-300/80" style={{ height: h + '%' }} />)}</div><div className="mt-2 flex items-center gap-1 text-[9px] text-white/55"><Activity size={11} /> 2 million rows processed</div></div> }
      ].map(({ n, title, body, visual }) => <article key={n} className="homepage-how-card flex min-h-[290px] flex-col justify-between overflow-hidden bg-cover bg-center p-5 text-white shadow-[0_12px_32px_rgba(20,20,30,.10)]"><div className="flex items-center justify-between"><span className="text-[10px] font-bold tracking-widest text--200">{n}</span></div><div className="flex flex-1 items-center justify-center py-5">{visual}</div><div><h3 className="text-xl font-semibold tracking-tight">{title}</h3><p className="mt-2 max-w-xs text-sm leading-6 text-white/75">{body}</p></div></article>)}
    </div></div></section>

    <section className="bg-[#f0f1f3] px-5 py-12 lg:px-8 lg:py-14"><div className="mx-auto max-w-7xl"><div className="relative overflow-hidden border border-[#e0e2e7] bg-[#fafbfc] px-7 py-9 shadow-[0_12px_40px_rgba(26,34,54,.045)] sm:px-10 md:flex md:items-center md:justify-between md:gap-10"><div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#dce8f3]/70 blur-3xl" /><div className="relative max-w-2xl"><div className="text-[10px] font-semibold tracking-[.2em] text-[#64748b]">READY WHEN YOU ARE</div><h2 className="mt-3 text-2xl font-semibold leading-tight tracking-[-.04em] text-[#202633] sm:text-3xl">Make your next migration a managed process.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-[#697386]">Bring your sources, destinations, and pipeline activity into one calm, organized workspace.</p></div><div className="relative mt-7 md:mt-0"><Link href={workspaceHref} className="inline-flex items-center justify-center gap-3 bg-[#202b3d] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#34445e]">Open ArcticShift <ArrowRight size={16} /></Link></div></div></div></section>

    <footer className="border-t border-[#dedee2] bg-[#f7f7f8]"><div className="mx-auto max-w-7xl px-5 py-5 lg:px-8"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center"><Image src="/arcticshift-horizontal-color.svg" alt="ArcticShift" width={108} height={28} /></div><nav aria-label="Footer" className="flex items-center gap-5 text-[11px] text-[#777780]"><Link href="/docs" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#17171b]">Documentation <ArrowUpRight size={11} /></Link><span>© {new Date().getFullYear()} ArcticShift</span></nav></div></div></footer>
  </main>;
}
