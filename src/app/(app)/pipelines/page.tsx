'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus, Play, RefreshCw, Activity, Pencil, Trash2, Database, Download } from 'lucide-react';
import { PipelineRoute } from '@/components/pipeline-route';
import { InlineError } from '@/components/inline-error';

function bytes(value: string | number | null | undefined) {
  if (value == null) return 'Size not reported';
  if (typeof value === 'string' && /^\\d+$/.test(value)) {
    let amount = BigInt(value);
    if (amount === 0n) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let index = 0;
    while (amount >= 1024n && index < units.length - 1) { amount /= 1024n; index += 1; }
    return amount.toString() + (index ? ' ' + units[index] : ' B');
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Size not reported';
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; const i = Math.min(Math.floor(Math.log(n)/Math.log(1024)),5);
  return (n/1024**i).toFixed(i ? 2 : 0)+' '+units[i];
}
function count(value: string | number | null | undefined) {
  if (value == null) return 'Not reported';
  if (typeof value === 'string' && /^\\d+$/.test(value)) return new Intl.NumberFormat().format(BigInt(value));
  const parsed = Number(value);
  return Number.isFinite(parsed) ? new Intl.NumberFormat().format(parsed) : 'Not reported';
}
export default function Pipelines() {
 const [rows,setRows]=useState<any[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(''),[runStartedFor,setRunStartedFor]=useState(''),[runStartedJobId,setRunStartedJobId]=useState('');
 async function load(){try{const r=await fetch('/api/pipelines',{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error?.message??'Unable to load pipelines.');const list=j.pipelines??[];setRows(list);setError('');return list;}catch(e){setError(e instanceof Error?e.message:'Unable to load pipelines.');return [];}}
 const polling=useRef(false);
 useEffect(()=>{let stopped=false;const tick=async()=>{if(polling.current||stopped)return;polling.current=true;try{const list=await load();const active=list.flatMap((p:any)=>{const job=p.jobs?.[0];return job&&['PENDING','QUEUED','RUNNING'].includes(job.status)?[job.id]:[];}).slice(0,10);if(active.length){await Promise.all(active.map((id:string)=>fetch('/api/jobs/'+encodeURIComponent(id),{cache:'no-store'}).catch(()=>null)));if(!stopped)await load();}}finally{polling.current=false;}};void tick();const timer=window.setInterval(()=>void tick(),5000);return()=>{stopped=true;window.clearInterval(timer);};},[]);
 async function run(id:string){setBusy(id);setRunStartedFor(id);setRunStartedJobId('');setError('');setNotice('');try{const r=await fetch('/api/pipelines/'+id+'/run',{method:'POST',headers:{'idempotency-key':crypto.randomUUID()}});const j=await r.json();if(!r.ok)throw new Error(j.error?.message??'Could not start this pipeline.');setRunStartedJobId(String(j.job?.id??''));setNotice('Migration accepted by the connected service. Live status and provider metrics will appear below as they are reported.');await load();}catch(e){setRunStartedFor('');setRunStartedJobId('');setError(e instanceof Error?e.message:'Could not start pipeline.');}finally{setBusy('');}}
 async function refresh(jobId:string){setBusy(jobId);setError('');try{const r=await fetch('/api/jobs/'+jobId,{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error?.message??'Could not refresh job status.');if(j.warning)throw new Error('Live status is temporarily unavailable. Showing the last saved metrics.');await load();}catch(e){setError(e instanceof Error?e.message:'Could not refresh job.');}finally{setBusy('');}}
 async function rename(p:any){const name=window.prompt('New pipeline name',p.name);if(name==null||name.trim()===p.name)return;setBusy(p.id);setError('');try{const r=await fetch('/api/pipelines/'+p.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({name})});const j=await r.json();if(!r.ok)throw new Error(j.error?.message??'Could not rename pipeline.');setNotice('Pipeline renamed.');await load();}catch(e){setError(e instanceof Error?e.message:'Could not rename pipeline.');}finally{setBusy('');}}
 function exportReport(p:any) {
  const report = {
   product: 'ArcticShift',
   reportGeneratedAt: new Date().toISOString(),
   pipeline: { id: p.id, name: p.name, project: p.project?.name, source: p.source?.name, destination: p.destination?.name, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt },
   recentRuns: (p.jobs ?? []).map((run:any) => ({ id: run.id, externalJobId: run.externalJobId, status: run.status, jobType: run.jobType, createdAt: run.createdAt, startedAt: run.startedAt, finishedAt: run.finishedAt, durationSeconds: run.duration, rowsReported: run.rowsSynced, bytesReported: run.bytesSynced, errorSummary: run.errorSummary })),
   metricNote: 'Rows and bytes are values reported by the connected execution service. Missing values are not estimated.',
  };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `arcticshift-${String(p.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-report.json`;
  anchor.click();
  URL.revokeObjectURL(url);
 }
 async function remove(p:any){if(!window.confirm('Delete “'+p.name+'”? This removes the remote connection configuration and local job history. Destination data is not deleted.'))return;setBusy(p.id);setError('');try{const r=await fetch('/api/pipelines/'+p.id,{method:'DELETE'});const j=r.status===204?{}:await r.json();if(!r.ok)throw new Error(j.error?.message??'Could not delete pipeline.');setNotice('Pipeline deleted. Existing destination data was left untouched.');await load();}catch(e){setError(e instanceof Error?e.message:'Could not delete pipeline.');}finally{setBusy('');}}
 return <div className="space-y-6 min-w-0">
  <div className="flex flex-wrap justify-between items-end gap-3"><div><div className="text-xs muted font-semibold">WORKSPACE / PIPELINES</div><h1 className="text-2xl font-bold mt-1">Pipelines</h1><p className="text-sm muted mt-1">Manage data flows, run syncs and monitor the latest migration.</p></div><Link className="btn btn-primary" href="/pipelines/new"><Plus size={15}/> Create pipeline</Link></div>
  {error&&<InlineError message={error} suggestion="Review the affected pipeline and retry. If the issue persists, inspect the request ID in server logs." />}{notice&&<div className="surface p-3 text-sm" role="status">{notice}</div>}
  <p className="text-xs muted">Rows and bytes are provider-reported totals. Completion percentage is not shown because an expected record total is not generally available. The latest 10 active jobs are refreshed every 5 seconds.</p>
  <div className="grid gap-4">{rows.map(p=>{const job=p.jobs?.[0],currentRun=runStartedFor===p.id&&runStartedJobId&&job?.id===runStartedJobId?job:null,status=job?.status??'NOT_RUN',done=status==='SUCCEEDED',terminal=['SUCCEEDED','FAILED','CANCELLED','INCOMPLETE'].includes(status);return <article className="surface p-4 md:p-5 min-w-0" key={p.id}>
   <div className="flex flex-wrap justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-base break-words">{p.name}</h2><span className="badge">{p.status}</span></div><p className="text-xs muted mt-1">{p.project.name}</p>
   <PipelineRoute source={p.source.name} destination={p.destination.name} status={status} /></div><div className="flex flex-wrap gap-2"><button className="btn" disabled={!!busy} onClick={()=>rename(p)}><Pencil size={13}/> Rename</button><Link className="btn" href={'/pipelines/new?pipelineId='+encodeURIComponent(p.id)}><Database size={13}/> Rediscover / edit</Link><button className="btn" onClick={()=>exportReport(p)}><Download size={13}/> Export report</button><button className="btn" disabled={!!busy} onClick={()=>remove(p)}><Trash2 size={13}/> Delete</button></div></div>
   <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-semibold">Latest run · {job?status.replaceAll('_',' '):'Not started'}</span><span className="muted">{done?'Provider confirmed completion':terminal?'Execution stopped':'Completion percentage unavailable'}</span></div>
   <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4"><div><div className="text-[11px] muted">Rows loaded</div><div className="text-sm font-semibold mt-1">{count(job?.rowsSynced)}</div></div><div><div className="text-[11px] muted">Transferred</div><div className="text-sm font-semibold mt-1">{bytes(job?.bytesSynced)}</div></div><div><div className="text-[11px] muted">Last run</div><div className="text-sm font-semibold mt-1">{job?.createdAt?new Date(job.createdAt).toLocaleString():'Never'}</div></div><div><div className="text-[11px] muted">Actions</div><div className="flex flex-wrap gap-2 mt-1">{job&&<><Link className="text-xs font-semibold" style={{color:'var(--blue)'}} href={'/activity/'+job.id}><Activity size={13} className="inline"/> Monitor</Link><button className="text-xs font-semibold" disabled={!!busy} onClick={()=>refresh(job.id)}><RefreshCw size={12} className="inline"/> Refresh</button></>}<button className="btn btn-primary" disabled={!!busy} onClick={()=>run(p.id)}>{busy===p.id?<RefreshCw size={13} className="inline animate-spin"/>:<Play size={13} className="inline"/>} {busy===p.id?'Starting…':'Run migration'}</button></div></div></div>
   {(runStartedFor===p.id||busy===p.id)&&<section className="mt-4 rounded-xl border p-4 space-y-3" style={{borderColor:'var(--line)',background:'var(--bg)'}} role="status" aria-live="polite">
    <div className="flex items-center justify-between gap-3"><div><div className="flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"/>{currentRun?.status?.replaceAll('_',' ')??(runStartedJobId?'Migration started':'Submitting migration')}</div><p className="text-xs muted mt-1">The run request has been sent. Waiting for the first provider status and metric sample.</p></div><button className="text-xs muted" onClick={()=>{setRunStartedFor('');setRunStartedJobId('')}}>Dismiss</button></div>
    <div className="h-2 rounded-full overflow-hidden" style={{background:'var(--surface, var(--line))'}} role="progressbar" aria-label="Migration has started; exact completion percentage is not yet available"><div className="migration-progress-indicator h-full w-1/3 rounded-full" style={{background:'var(--accent)'}}/></div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><div><div className="text-[10px] muted uppercase tracking-wide">Records reported</div><div className="text-sm font-semibold mt-1">{currentRun?count(currentRun.rowsSynced):'Waiting for sample'}</div></div><div><div className="text-[10px] muted uppercase tracking-wide">Data transferred</div><div className="text-sm font-semibold mt-1">{currentRun?bytes(currentRun.bytesSynced):'Waiting for sample'}</div></div><div><div className="text-[10px] muted uppercase tracking-wide">Execution</div><div className="text-sm font-semibold mt-1">{currentRun?.status??(runStartedJobId?'Provider accepted':'Submitting')}</div></div></div>
    {currentRun&&<Link className="text-xs font-semibold" style={{color:'var(--blue)'}} href={'/activity/'+currentRun.id}>Open live migration monitor <Activity size={12} className="inline"/></Link>}
   </section>}
   {job?.errorSummary&&<p className="mt-3 text-xs text-red-600">{job.errorSummary}</p>}
   {(p.jobs?.length ?? 0) > 1 && <details className="mt-4 border-t pt-3" style={{borderColor:'var(--line)'}}><summary className="cursor-pointer text-xs font-semibold">Recent runs · compare last {p.jobs.length}</summary><div className="mt-2 space-y-2">{p.jobs.slice(1).map((run:any)=><div key={run.id} className="grid grid-cols-2 gap-2 rounded-md p-2 text-xs md:grid-cols-4" style={{background:'var(--bg)'}}><span><b>{run.status}</b><span className="block muted">{new Date(run.createdAt).toLocaleString()}</span></span><span>Rows: <b>{count(run.rowsSynced)}</b></span><span>Bytes: <b>{bytes(run.bytesSynced)}</b></span><span>Duration: <b>{run.duration == null ? 'Not reported' : run.duration+'s'}</b></span></div>)}</div></details>}
  </article>})}{!rows.length&&<section className="surface p-10 text-center"><p className="font-semibold">No pipelines yet</p><p className="text-sm muted mt-1">Create a project, connect a source and destination, then discover streams.</p><Link className="btn btn-primary mt-4" href="/pipelines/new">Create your first pipeline</Link></section>}</div>
 </div>;
}
