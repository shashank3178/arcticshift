"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, X } from "lucide-react";

export default function PublicNavbarMobile({ workspaceHref, active }: { workspaceHref: string; active?: "connectors" }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const linkClass = "block rounded-lg px-4 py-3 text-sm font-medium transition-colors hover:bg-white/10 hover:text-white";

  return (
    <div className="relative sm:hidden">
      <button
        type="button"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        aria-controls="mobile-public-navigation"
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        <span className="relative flex h-5 w-5 items-center justify-center">
          <Menu size={21} className={`absolute transition-all duration-200 ${open ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"}`} />
          <X size={21} className={`absolute transition-all duration-200 ${open ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"}`} />
        </span>
      </button>

      <div
        id="mobile-public-navigation"
        aria-hidden={!open}
        className={`absolute right-0 top-[calc(100%+12px)] w-[min(86vw,320px)] origin-top-right overflow-hidden rounded-xl border border-white/10 bg-[#101014]/[.98] p-2 shadow-[0_18px_55px_rgba(0,0,0,.55)] backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(.2,.8,.2,1)] ${open ? "visible translate-y-0 scale-100 opacity-100 delay-0" : "invisible -translate-y-2 scale-[.98] opacity-0 delay-300"}`}
      >
        <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
          <Link tabIndex={open ? 0 : -1} href="/connectors" aria-current={active === "connectors" ? "page" : undefined} onClick={() => setOpen(false)} className={`${linkClass} ${active === "connectors" ? "bg-white/10 text-white" : "text-white/75"}`}>Connectors</Link>
          <Link tabIndex={open ? 0 : -1} href="/docs" target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={`${linkClass} flex items-center justify-between text-white/75`}>Documentation <ArrowUpRight size={14} /></Link>
          <Link tabIndex={open ? 0 : -1} href="/auth/login?returnTo=/dashboard" onClick={() => setOpen(false)} className={`${linkClass} text-white/75`}>Sign in</Link>
          <Link tabIndex={open ? 0 : -1} href={workspaceHref} onClick={() => setOpen(false)} className="mt-1 flex items-center justify-between rounded-lg bg-white px-4 py-3 text-sm font-semibold text-[#111116] transition-colors hover:bg-cyan-100">Open workspace <ArrowUpRight size={15} /></Link>
        </nav>
      </div>
    </div>
  );
}
