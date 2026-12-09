'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeftRight, ArrowUpRight, Boxes, FolderKanban, LayoutDashboard, PlugZap, Settings, Menu, X, ChevronRight, Plus, PanelLeftClose, PanelLeftOpen, BookOpen } from 'lucide-react';

const nav = [
  ['Overview', '/dashboard', LayoutDashboard], ['Projects', '/projects', FolderKanban],
  ['Pipelines', '/pipelines', ArrowLeftRight], ['Integrations', '/integrations', Boxes],
  ['Connections', '/connections', PlugZap], ['Activity', '/activity', Activity], ['Settings', '/settings', Settings],
] as const;
type Workspace = { id: string; name: string; slug: string; members?: Array<{ role: string }> };
export function Shell({ children, user }: { children: React.ReactNode; user: { name?: string | null; email?: string | null } }) {
  const path = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false), [sidebarCollapsed, setSidebarCollapsed] = useState(false), [workspaces, setWorkspaces] = useState<Workspace[]>([]), [active, setActive] = useState(''), [switching, setSwitching] = useState(false), [workspaceQuery, setWorkspaceQuery] = useState(''), [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const activeWorkspace = workspaces.find(w => w.id === active);
  const filteredWorkspaces = useMemo(() => workspaces.filter(w => w.name.toLowerCase().includes(workspaceQuery.trim().toLowerCase())), [workspaces, workspaceQuery]);
  useEffect(() => { fetch('/api/organizations', { cache: 'no-store' }).then(r => r.json()).then(j => { setWorkspaces(j.organizations ?? []); setActive(j.activeOrganizationId ?? ''); const current = (j.organizations ?? []).find((w: Workspace) => w.id === j.activeOrganizationId); setWorkspaceQuery(current?.name ?? ''); }).catch(() => {}); }, []);
  async function switchWorkspace(id: string) {
    if (!id) return; if (id === active) { setWorkspaceMenuOpen(false); setWorkspaceQuery(activeWorkspace?.name ?? ''); return; } setSwitching(true);
    try { const r = await fetch('/api/organizations/active', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId: id }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error?.message ?? 'Could not switch workspace.'); setActive(id); const chosen = workspaces.find(w => w.id === id); setWorkspaceQuery(chosen?.name ?? ''); setWorkspaceMenuOpen(false); router.refresh(); window.location.reload(); }
    catch (e) { window.alert(e instanceof Error ? e.message : 'Could not switch workspace.'); } finally { setSwitching(false); }
  }
  async function createWorkspace() {
    const name = window.prompt('New workspace name'); if (!name?.trim()) return;
    try { const r = await fetch('/api/organizations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error?.message ?? 'Could not create workspace.'); window.location.reload(); }
    catch (e) { window.alert(e instanceof Error ? e.message : 'Could not create workspace.'); }
  }
  return <div className="min-h-screen min-w-0">
    <aside className={'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r p-4 transition-[width,padding,transform] duration-300 ease-in-out lg:translate-x-0 ' + (sidebarCollapsed ? 'lg:w-16 lg:p-2 ' : 'lg:w-64 lg:p-4 ') + (open ? 'translate-x-0' : '-translate-x-full')} style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}>
      <div className={'flex h-12 shrink-0 items-center ' + (sidebarCollapsed ? 'justify-center' : 'justify-between px-2')}>
        <Link href="/dashboard" aria-label="ArcticShift dashboard" className="flex min-w-0 items-center justify-center overflow-hidden">
          <Image className={sidebarCollapsed ? 'hidden' : 'block'} src="/arcticshift-horizontal-color.svg" alt="ArcticShift" width={158} height={48} priority />
          <span className={sidebarCollapsed ? 'flex h-9 w-9 items-center justify-center rounded-lg text-sm font-black' : 'hidden'} style={{ background: 'var(--frost)', color: 'var(--navy)' }}>A</span>
        </Link>
        <button className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg)] lg:flex" onClick={() => setSidebarCollapsed(value => !value)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {sidebarCollapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
        </button>
        <button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation"><X size={18} /></button>
      </div>
      <div className={'mt-7 mb-2 overflow-hidden whitespace-nowrap px-2 text-[10px] font-bold tracking-widest muted transition-[opacity,max-height,margin] duration-200 ' + (sidebarCollapsed ? 'max-h-0 opacity-0 lg:mb-1 lg:mt-3' : 'max-h-6 opacity-100')}>WORKSPACE</div>
      <nav className="space-y-1">
        {nav.map(([title, href, Icon]) => {
          const activePage = path === href || path.startsWith(href + '/');
          return <Link key={href} href={href} title={sidebarCollapsed ? title : undefined} onClick={() => setOpen(false)} className={'sidebar-link overflow-hidden transition-[padding,gap,background-color,color] duration-300 ease-in-out ' + (sidebarCollapsed ? 'lg:justify-center lg:gap-0 lg:px-0 ' : '') + (activePage ? 'active' : '')}>
            <Icon size={17} className="shrink-0"/>
            <span className={'min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ' + (sidebarCollapsed ? 'lg:max-w-0 lg:opacity-0' : 'max-w-40 opacity-100')}>{title}</span>
            {activePage && <ChevronRight size={14} className={'shrink-0 transition-opacity duration-200 ' + (sidebarCollapsed ? 'lg:hidden' : '')}/>}
          </Link>;
        })}
      </nav>
      <Link href="/docs" target="_blank" rel="noopener noreferrer" title={sidebarCollapsed ? 'Documentation' : undefined} className={'sidebar-link mt-2 overflow-hidden transition-[padding,gap] duration-300 ease-in-out ' + (sidebarCollapsed ? 'lg:justify-center lg:gap-0 lg:px-0' : '')}>
        <BookOpen size={17} className="shrink-0"/><span className={'min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ' + (sidebarCollapsed ? 'lg:max-w-0 lg:opacity-0' : 'max-w-40 opacity-100')}>Documentation</span><ArrowUpRight size={14} className={'shrink-0 ' + (sidebarCollapsed ? 'lg:hidden' : '')}/>
      </Link>
      <div className={'mt-auto overflow-hidden rounded-lg transition-all duration-300 ease-in-out ' + (sidebarCollapsed ? 'lg:p-1' : 'p-3')} style={{ background: 'var(--bg)' }}>
        <div className={'text-xs font-semibold whitespace-nowrap ' + (sidebarCollapsed ? 'lg:text-center' : '')}>{sidebarCollapsed ? <span className="lg:hidden">ArcticShift</span> : 'ArcticShift'}{sidebarCollapsed && <span className="hidden lg:inline">A</span>}</div>
        <div className={'mt-1 overflow-hidden whitespace-nowrap text-[11px] muted transition-[max-height,opacity] duration-200 ' + (sidebarCollapsed ? 'lg:max-h-0 lg:opacity-0' : 'max-h-6 opacity-100')}>Data integration platform</div>
      </div>
    </aside>
    <div className={'min-w-0 pt-14 transition-[padding] duration-300 ease-in-out ' + (sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64')}>
      <header className={'fixed inset-x-0 top-0 z-50 flex h-14 min-h-14 flex-nowrap items-center gap-3 border-b px-3 transition-[left] duration-300 ease-in-out md:px-6 ' + (sidebarCollapsed ? 'lg:left-16' : 'lg:left-64')}  style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}>
        <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={20}/></button>
        <div className="ml-auto flex min-w-0 flex-nowrap items-center justify-end gap-2">
          <div className="relative w-[min(44vw,240px)] shrink-0">
            <label className="sr-only" htmlFor="workspace-switcher">Search and select workspace</label>
            <input id="workspace-switcher" className="field h-9 py-1.5 text-xs" value={workspaceQuery} disabled={switching} placeholder={activeWorkspace?.name ?? 'Search workspaces'} autoComplete="off" aria-expanded={workspaceMenuOpen} aria-controls="workspace-options" onFocus={() => { setWorkspaceQuery(''); setWorkspaceMenuOpen(true); }} onChange={e => { setWorkspaceQuery(e.target.value); setWorkspaceMenuOpen(true); }} onKeyDown={e => { if (e.key === 'Escape') { setWorkspaceMenuOpen(false); setWorkspaceQuery(activeWorkspace?.name ?? ''); } if (e.key === 'Enter' && filteredWorkspaces[0]) { e.preventDefault(); void switchWorkspace(filteredWorkspaces[0].id); } }} />
            {workspaceMenuOpen && <div id="workspace-options" role="listbox" className="absolute right-0 top-full z-[70] mt-1 max-h-64 w-full overflow-y-auto rounded-md border p-1 shadow-xl" style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}>
              {filteredWorkspaces.length ? filteredWorkspaces.map(w => <button key={w.id} type="button" role="option" aria-selected={w.id === active} className="block w-full rounded px-3 py-2 text-left text-xs hover:bg-[var(--bg)]" onMouseDown={e => e.preventDefault()} onClick={() => void switchWorkspace(w.id)}>{w.name}{w.id === active ? ' · Current' : ''}</button>) : <p className="px-3 py-2 text-xs muted">No matching workspaces</p>}
            </div>}
          </div>
          <button className="btn shrink-0 py-1.5" title="Create workspace" onClick={createWorkspace}><Plus size={14}/><span className="hidden sm:inline">Workspace</span></button>
          <div className="hidden shrink-0 text-right xl:block"><div className="text-[10px] muted">Signed in as</div><div className="text-xs font-semibold">{user.name ?? user.email ?? 'Your account'}</div><div className="text-[11px] muted">{user.email}</div></div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold" style={{ background: 'var(--frost)', color: 'var(--navy)' }}>{(user.name ?? user.email ?? 'A').slice(0,1).toUpperCase()}</div>
          <a className="btn shrink-0 py-1.5" href="/auth/logout">Sign out</a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1500px] min-w-0 p-4 md:p-7" onClick={() => { if (workspaceMenuOpen) { setWorkspaceMenuOpen(false); setWorkspaceQuery(activeWorkspace?.name ?? ''); } }}>{children}</main>
    </div>
    {open && <button className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation"/>}
    <div className="desktop-required" role="status"><div className="rounded-xl border bg-white p-5 text-center shadow-xl"><div className="text-base font-bold">Please use ArcticShift on a desktop</div><p className="mt-2 text-sm">The workspace is designed for a desktop, laptop or wide tablet. Open this page on a wider screen for the best experience.</p></div></div>
  </div>;
}
