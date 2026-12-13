import Link from 'next/link';
import { auth0 } from '@/lib/auth0';
import { ArrowUpRight } from 'lucide-react';
import PublicNavbarMobile from '@/components/PublicNavbarMobile';

export default async function PublicNavbar({ active }: { active?: 'connectors' }) {
  const session = await auth0.getSession();
  const workspaceHref = session?.user ? '/dashboard' : '/auth/login?returnTo=/dashboard';
  return <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-black shadow-[0_4px_18px_rgba(0,0,0,.28)]">
    <div className="mx-auto flex h-[68px] max-w-[1500px] items-center justify-between gap-6 px-5 lg:px-8">
      <Link href="/" aria-label="ArcticShift home" className="flex shrink-0 items-center"><img src="https://res.cloudinary.com/ddtqsfyj/image/upload/v1796382766/arcticshift-inverse-2048.png" alt="ArcticShift" className="h-18 w-auto max-w-[205px] object-contain" /></Link>
      <nav aria-label="Main navigation" className="hidden shrink-0 items-center gap-4 text-[12px] font-semibold sm:flex">
        <Link href="/connectors" aria-current={active === 'connectors' ? 'page' : undefined} className={active === 'connectors' ? 'text-white underline decoration-cyan-300 underline-offset-[25px]' : 'hidden items-center text-white/80 transition hover:text-white sm:inline'}>Connectors</Link>
        <Link href="/docs" target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 text-white/80 transition hover:text-white sm:inline-flex">Documentation <ArrowUpRight size={12} /></Link>
        <Link href="/auth/login?returnTo=/dashboard" className="hidden text-white/80 transition hover:text-white sm:inline">Sign in</Link>
        <Link href={workspaceHref} className="bg-white px-4 py-2.5 text-[#111116] transition hover:bg-cyan-100">Open workspace <ArrowUpRight size={13} className="ml-1 inline" /></Link>
      </nav>
      <PublicNavbarMobile workspaceHref={workspaceHref} active={active} />
    </div>
  </header>;
}
