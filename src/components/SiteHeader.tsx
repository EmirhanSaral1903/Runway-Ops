"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AirportSearch } from "./AirportSearch";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { UnitsSwitcher } from "./UnitsSwitcher";

export function SiteHeader() {
  const pathname = usePathname();
  const onHome = pathname === "/";
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-bold tracking-tight text-white">
          <Logo />
          <span>
            Runway<span className="text-sky-400">Ops</span>
          </span>
        </Link>
        <div className="ml-auto flex flex-1 items-center justify-end gap-3">
          {!onHome && (
            <div className="hidden w-full max-w-sm sm:block">
              <AirportSearch compact />
            </div>
          )}
          <UnitsSwitcher />
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" className="fill-sky-500/15 stroke-sky-500/40" />
      <rect x="13" y="5" width="6" height="22" rx="1" className="fill-slate-300" transform="rotate(35 16 16)" />
      <line x1="16" y1="8" x2="16" y2="24" className="stroke-slate-900" strokeDasharray="2 2" transform="rotate(35 16 16)" />
    </svg>
  );
}
