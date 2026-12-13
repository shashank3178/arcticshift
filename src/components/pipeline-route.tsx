import { ArrowRight, Database, Warehouse } from 'lucide-react';

export function PipelineRoute({ source, destination, status }: {
  source: string;
  destination: string;
  status?: string;
}) {
  const healthy = status === 'SUCCEEDED' || status === 'ACTIVE';
  return (
    <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-md border p-3" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }} aria-label={`Data route from ${source} to ${destination}`}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md" style={{ background: 'var(--frost)', color: 'var(--navy)' }}><Database size={16}/></span>
        <span className="min-w-0"><span className="block text-[9px] font-bold tracking-widest muted">SOURCE</span><span className="block truncate text-xs font-semibold">{source}</span></span>
      </div>
      <div className="flex flex-col items-center gap-1 px-1">
        <span className="h-px w-8" style={{ background: healthy ? 'var(--teal)' : 'var(--line)' }}/>
        <ArrowRight size={15} style={{ color: healthy ? 'var(--teal)' : 'var(--muted)' }}/>
        <span className="text-[9px] font-semibold tracking-wide muted">DATA ROUTE</span>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2 text-right">
        <span className="min-w-0"><span className="block text-[9px] font-bold tracking-widest muted">DESTINATION</span><span className="block truncate text-xs font-semibold">{destination}</span></span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md" style={{ background: 'var(--frost)', color: 'var(--navy)' }}><Warehouse size={16}/></span>
      </div>
    </div>
  );
}
