import { WorkspaceManager } from '@/components/workspace-manager';
import Link from 'next/link';
import { requireOrg } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { ArrowUpRight, Building2, FolderKanban, KeyRound, UserRound, ShieldCheck } from 'lucide-react';

export default async function Settings() {
  const auth = await requireOrg();
  if (auth.error) redirect('/onboarding');
  const user = auth.user as typeof auth.user & { name?: string | null; email?: string | null };
  const org = auth.org;
  const membership = auth.membership;

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div><div className="text-xs font-bold uppercase tracking-[.18em] muted">Workspace / Settings</div><h1 className="mt-2 text-3xl font-semibold tracking-tight">Settings</h1><p className="mt-2 text-sm muted">Your account, workspace identity, and access information.</p></div>
      <section className="surface overflow-hidden">
        <div className="flex items-center gap-3 border-b p-5" style={{ borderColor: 'var(--line)' }}><div className="flex h-10 w-10 items-center justify-center rounded-md" style={{ background: 'var(--frost)', color: 'var(--blue)' }}><UserRound size={19}/></div><div><h2 className="font-semibold">Your account</h2><p className="text-xs muted">Identity provided by your sign-in provider</p></div></div>
        <dl className="grid gap-5 p-5 sm:grid-cols-2"><div><dt className="text-xs muted">Display name</dt><dd className="mt-1 text-sm font-semibold">{user.name || 'Not provided'}</dd></div><div><dt className="text-xs muted">Email address</dt><dd className="mt-1 text-sm font-semibold">{user.email || 'Not provided'}</dd></div><div><dt className="text-xs muted">Membership role</dt><dd className="mt-1 text-sm font-semibold">{membership.role}</dd></div><div><dt className="text-xs muted">Authentication</dt><dd className="mt-1 text-sm font-semibold">Managed by Auth0</dd></div></dl>
      </section>
      <section className="surface overflow-hidden">
        <div className="flex items-center gap-3 border-b p-5" style={{ borderColor: 'var(--line)' }}><div className="flex h-10 w-10 items-center justify-center rounded-md" style={{ background: 'var(--frost)', color: 'var(--blue)' }}><Building2 size={19}/></div><div><h2 className="font-semibold">Workspace</h2><p className="text-xs muted">Workspace details and current access scope</p></div></div>
        <dl className="grid gap-5 p-5 sm:grid-cols-2"><div><dt className="text-xs muted">Workspace name</dt><dd className="mt-1 text-sm font-semibold">{org.name}</dd></div><div><dt className="text-xs muted">Workspace slug</dt><dd className="mt-1 text-sm font-semibold">{org.slug}</dd></div><div><dt className="text-xs muted">Your role</dt><dd className="mt-1 text-sm font-semibold">{membership.role}</dd></div><div><dt className="text-xs muted">Workspace ID</dt><dd className="mt-1 break-all font-mono text-xs">{org.id}</dd></div></dl>
      </section>
      <WorkspaceManager />
      <div className="grid gap-4 md:grid-cols-2">
        <Link href="/projects" className="surface flex items-start gap-3 p-5 transition hover:border-blue-300"><FolderKanban size={20} style={{ color: 'var(--blue)' }}/><div className="flex-1"><h3 className="text-sm font-semibold">Project management</h3><p className="mt-1 text-xs leading-5 muted">Create projects, organize integrations, and manage migration pipelines.</p></div><ArrowUpRight size={16} className="muted"/></Link>
        <div className="surface flex items-start gap-3 p-5"><KeyRound size={20} style={{ color: 'var(--blue)' }}/><div><h3 className="text-sm font-semibold">Sign-in and credentials</h3><p className="mt-1 text-xs leading-5 muted">Account authentication is managed by Auth0. integration service credentials are encrypted and managed separately under Connections.</p></div></div>
        <div className="surface flex items-start gap-3 p-5 md:col-span-2"><ShieldCheck size={20} style={{ color: 'var(--teal)' }}/><div><h3 className="text-sm font-semibold">Security</h3><p className="mt-1 text-xs leading-5 muted">Never share database passwords, integration service client secrets, or encryption keys in support requests. Rotate credentials at their provider if they are exposed.</p></div></div>
      </div>
    </div>
  );
}
