"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity, ArrowUpRight, Boxes, CheckCircle2, Clock3,
  Database, RefreshCw, Workflow, Zap,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

type Observation = {
  jobId: string | null;
  metricKey: string;
  numericValue: string | null;
  unit: string | null;
  quality: string;
  sourceKind: string;
  observedAt: string;
};
type Job = {
  id: string; externalJobId: string; status: string; jobType: string;
  createdAt: string; startedAt: string | null; finishedAt: string | null;
  duration: number | null; rowsSynced: string | null; bytesSynced: string | null;
  errorSummary: string | null;
  pipeline: { id: string; name: string; project: { name: string } };
};
type Props = {
  totals: { projects: number; integrations: number; pipelines: number; jobs: number; running: number; succeeded: number; failed: number; cancelled: number };
  jobs: Job[];
  observations: Observation[];
  health: { installations: number; healthy: number; capabilitiesAvailable: number; capabilitiesUnknown: number; webhookPending: number };
  activity: { action: string; createdAt: string }[];
  generatedAt: string;
};
const numberFormat = new Intl.NumberFormat();
function formatBytes(value: string | null | undefined) {
  if (value == null) return "Not reported";
  try {
    let n = BigInt(value);
    if (n === 0n) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    while (n >= 1024n && i < units.length - 1) { n /= 1024n; i++; }
    return `${numberFormat.format(n)} ${units[i]}`;
  } catch { return "Not reported"; }
}
function formatRows(value: string | null | undefined) {
  if (value == null) return "Not reported";
  try { return numberFormat.format(BigInt(value)); } catch { return "Not reported"; }
}
function statusTone(status: string) {
  if (status === "SUCCEEDED" || status === "AVAILABLE") return "text-emerald-700 bg-emerald-50";
  if (status === "FAILED" || status === "UNSUPPORTED") return "text-rose-700 bg-rose-50";
  if (["RUNNING", "QUEUED", "PENDING"].includes(status)) return "text-blue-700 bg-blue-50";
  return "text-slate-600 bg-slate-100";
}
function shortDate(value: string) {
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
export default function DashboardObservability({ totals, jobs, observations, health, activity, generatedAt }: Props) {
  const router = useRouter();
  const [range, setRange] = useState<"24h" | "7d" | "30d">("24h");
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 15000);
    return () => window.clearInterval(timer);
  }, [router]);
  const filtered = useMemo(() => {
    const duration = range === "24h" ? 24 * 3600000 : range === "7d" ? 7 * 86400000 : 30 * 86400000;
    const cutoff = Date.now() - duration;
    return observations.filter(item => new Date(item.observedAt).getTime() >= cutoff && item.quality === "OBSERVED");
  }, [observations, range]);
  const chartData = useMemo(() => {
    // Each provider sample is cumulative per job. Keep the latest sample per job
    // and metric in each time bucket before aggregating jobs; never sum samples.
    const buckets = new Map<string, Map<string, { metricKey: string; value: number }>>();
    for (const item of filtered) {
      if (!item.jobId || item.numericValue == null) continue;
      const date = new Date(item.observedAt);
      const key = range === "24h"
        ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()).toISOString()
        : new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString();
      const value = Number(item.numericValue);
      if (!Number.isFinite(value)) continue;
      const bucket = buckets.get(key) ?? new Map<string, { metricKey: string; value: number }>();
      const sampleKey = `${item.jobId}:${item.metricKey}`;
      if (!bucket.has(sampleKey)) bucket.set(sampleKey, { metricKey: item.metricKey, value });
      buckets.set(key, bucket);
    }
    return [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, samples]) => {
      const point: { label: string; rows?: number; bytes?: number } = { label: shortDate(key) };
      for (const sample of samples.values()) {
        if (sample.metricKey === "rows_synced") point.rows = (point.rows ?? 0) + sample.value;
        if (sample.metricKey === "bytes_synced") point.bytes = (point.bytes ?? 0) + sample.value;
      }
      return point;
    });
  }, [filtered, range]);
  const latestObservation = observations.reduce<string | null>((latest, item) => !latest || item.observedAt > latest ? item.observedAt : latest, null);
  const kpis = [
    { label: "Active migrations", value: totals.running, note: "Queued and running jobs", icon: Activity, accent: "text-blue-600" },
    { label: "Records migrated", value: jobs.reduce((sum, job) => { try { return sum + (job.rowsSynced == null ? 0n : BigInt(job.rowsSynced)); } catch { return sum; } }, 0n).toString(), note: "Across the latest 100 jobs", icon: Database, accent: "text-cyan-700" },
    { label: "Data transferred", value: formatBytes(jobs.reduce((sum, job) => { try { return sum + (job.bytesSynced == null ? 0n : BigInt(job.bytesSynced)); } catch { return sum; } }, 0n).toString()), note: "Across the latest 100 jobs", icon: Zap, accent: "text-violet-600" },
    { label: "Success rate", value: totals.succeeded + totals.failed ? `${Math.round((totals.succeeded / (totals.succeeded + totals.failed)) * 100)}%` : "—", note: "Completed jobs only", icon: CheckCircle2, accent: "text-emerald-600" },
  ];
  return <div className="space-y-6 min-w-0">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><div className="text-xs muted font-semibold">WORKSPACE / OVERVIEW</div><h1 className="text-2xl font-bold mt-1">Migration observability</h1><p className="text-sm muted mt-1">A live view of migration health, execution and provider-reported data movement.</p></div>
      <div className="flex items-center gap-2"><span className="text-xs muted hidden sm:inline">Updated {new Date(generatedAt).toLocaleTimeString()}</span><button className="btn" disabled={refreshing} onClick={() => { setRefreshing(true); router.refresh(); window.setTimeout(() => setRefreshing(false), 800); }}><RefreshCw size={14} className={refreshing ? "animate-spin" : ""}/> Refresh</button><Link className="btn btn-primary" href="/pipelines/new"><Workflow size={14}/> New pipeline</Link></div>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map(item => <div className="surface p-4" key={item.label}><div className="flex justify-between items-center"><span className="text-sm muted">{item.label}</span><item.icon size={17} className={item.accent}/></div><div className="metric mt-3 break-words">{item.value}</div><div className="text-[11px] muted mt-1">{item.note}</div></div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
      <section className="surface p-4 min-w-0">
        <div className="flex flex-wrap justify-between gap-3 items-start"><div><h2 className="font-semibold">Observed data movement</h2><p className="text-xs muted mt-1">Latest provider-reported cumulative counters per job, grouped by observation time.</p></div><div className="flex gap-1 rounded border p-1" style={{borderColor:"var(--line)"}}>{(["24h","7d","30d"] as const).map(value=><button key={value} onClick={()=>setRange(value)} className="rounded px-2 py-1 text-xs font-semibold" style={{background:range===value?"var(--frost)":"transparent",color:range===value?"var(--blue)":"var(--muted)"}}>{value}</button>)}</div></div>
        {chartData.length ? <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div><div className="text-xs font-semibold muted mb-2">RECORDS OBSERVED</div><div className="h-52"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="rowsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0f9f9a" stopOpacity={0.24}/><stop offset="95%" stopColor="#0f9f9a" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5eaf1"/><XAxis dataKey="label" tick={{fontSize:10}} axisLine={false} tickLine={false}/><YAxis tick={{fontSize:10}} axisLine={false} tickLine={false} width={48}/><Tooltip/><Area type="monotone" dataKey="rows" name="Records" stroke="#0f9f9a" fill="url(#rowsFill)" connectNulls={false}/></AreaChart></ResponsiveContainer></div></div>
          <div><div className="text-xs font-semibold muted mb-2">BYTES OBSERVED</div><div className="h-52"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="bytesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2458d3" stopOpacity={0.2}/><stop offset="95%" stopColor="#2458d3" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5eaf1"/><XAxis dataKey="label" tick={{fontSize:10}} axisLine={false} tickLine={false}/><YAxis tick={{fontSize:10}} axisLine={false} tickLine={false} width={48}/><Tooltip/><Area type="monotone" dataKey="bytes" name="Bytes" stroke="#2458d3" fill="url(#bytesFill)" connectNulls={false}/></AreaChart></ResponsiveContainer></div></div>
        </div> : <div className="mt-4 rounded border border-dashed p-8 text-center" style={{borderColor:"var(--line)"}}><Database className="mx-auto muted" size={22}/><p className="text-sm font-semibold mt-2">No provider observations in this period</p><p className="text-xs muted mt-1">Charts populate when Airbyte reports row or byte counters. Missing values are not treated as zero.</p></div>}
        <div className="flex flex-wrap gap-4 mt-3 text-[11px] muted"><span>Source: Airbyte API / webhook</span><span>Quality: observed only</span><span>Latest sample: {latestObservation ? new Date(latestObservation).toLocaleString() : "Not reported"}</span></div>
      </section>

      <section className="surface p-4"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Execution health</h2><p className="text-xs muted mt-1">Persisted job state across this workspace.</p></div><Link href="/activity" className="text-xs font-semibold" style={{color:"var(--blue)"}}>View all <ArrowUpRight size={13} className="inline"/></Link></div>
        <div className="mt-4 space-y-3">{[{label:"Succeeded",value:totals.succeeded,color:"#0f9f9a"},{label:"Running / queued",value:totals.running,color:"#2458d3"},{label:"Failed",value:totals.failed,color:"#e05252"},{label:"Cancelled",value:totals.cancelled,color:"#94a3b8"}].map(item=><div key={item.label}><div className="flex justify-between text-xs mb-1"><span className="muted">{item.label}</span><b>{numberFormat.format(item.value)}</b></div><div className="h-2 rounded-full overflow-hidden" style={{background:"var(--bg)"}}><div className="h-full rounded-full" style={{width:`${totals.jobs ? Math.min(100,item.value/totals.jobs*100) : 0}%`,background:item.color}}/></div></div>)}</div>
        <div className="grid grid-cols-2 gap-2 mt-5"><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Projects</div><div className="text-xl font-bold mt-1">{totals.projects}</div></div><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Pipelines</div><div className="text-xl font-bold mt-1">{totals.pipelines}</div></div></div>
      </section>
    </div>

    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <section className="surface min-w-0"><div className="flex justify-between items-center p-4"><div><h2 className="font-semibold">Recent migration runs</h2><p className="text-xs muted mt-1">Latest persisted provider and webhook state</p></div><Link href="/activity" className="text-xs font-semibold" style={{color:"var(--blue)"}}>Activity <ArrowUpRight size={13} className="inline"/></Link></div><div className="table-wrap"><table><thead><tr><th>PIPELINE / PROJECT</th><th>STATUS</th><th>RECORDS</th><th>TRANSFERRED</th><th>STARTED</th></tr></thead><tbody>{jobs.length ? jobs.slice(0,8).map(job=><tr key={job.id}><td><Link href={`/activity/${job.id}`} className="font-semibold hover:underline">{job.pipeline.name}</Link><div className="text-[11px] muted">{job.pipeline.project.name}</div></td><td><span className={`badge ${statusTone(job.status)}`}>{job.status}</span></td><td className="text-xs">{formatRows(job.rowsSynced)}</td><td className="text-xs">{formatBytes(job.bytesSynced)}</td><td className="text-xs muted">{job.startedAt ? new Date(job.startedAt).toLocaleString() : new Date(job.createdAt).toLocaleString()}</td></tr>) : <tr><td colSpan={5} className="py-10 text-center muted">No migration runs yet. Create a pipeline and start a sync to see activity.</td></tr>}</tbody></table></div></section>

      <section className="surface p-4"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Connection observability</h2><p className="text-xs muted mt-1">Installation health and detected provider capabilities.</p></div><Boxes size={17} className="muted"/></div>
        <div className="grid grid-cols-2 gap-2 mt-4"><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Installations</div><div className="text-xl font-bold mt-1">{health.installations}</div></div><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Verified installations</div><div className="text-xl font-bold mt-1">{health.healthy}</div></div><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Capabilities available</div><div className="text-xl font-bold mt-1">{health.capabilitiesAvailable}</div></div><div className="rounded p-3" style={{background:"var(--bg)"}}><div className="text-xs muted">Capabilities unknown</div><div className="text-xl font-bold mt-1">{health.capabilitiesUnknown}</div></div></div>
        <div className="mt-3 flex items-center justify-between text-xs"><span className="muted">Webhook events awaiting processing</span><b>{health.webhookPending}</b></div>
        <Link href="/connections" className="btn mt-4 w-full">Manage connections <ArrowUpRight size={13}/></Link>
      </section>
    </div>
    <section className="surface p-4"><div className="flex justify-between items-center"><div><h2 className="font-semibold">Workspace activity</h2><p className="text-xs muted mt-1">Recent configuration and operational events</p></div><Clock3 size={17} className="muted"/></div><div className="mt-3 divide-y" style={{borderColor:"var(--line)"}}>{activity.length ? activity.map((event,index)=><div key={index} className="flex items-center gap-3 py-3 text-sm"><span className="h-2 w-2 rounded-full shrink-0" style={{background:"var(--teal)"}}/><span className="flex-1">{event.action.replaceAll("."," ")}</span><span className="text-xs muted">{new Date(event.createdAt).toLocaleString()}</span></div>) : <p className="text-sm muted py-5">Workspace events will appear here.</p>}</div></section>
    <p className="text-[11px] muted">Auto-refreshes every 15 seconds. Job totals reflect persisted runs; charts include only observations marked OBSERVED. Unknown provider metrics remain unavailable, not zero.</p>
  </div>;
}
