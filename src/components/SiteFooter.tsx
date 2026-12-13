"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/I18nProvider";

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-400">
      <p>{t.footer.data}</p>
      <p className="mt-1 text-amber-500/70">{t.footer.disclaimer}</p>
      <p className="mt-2">
        <Link href="/developers" className="text-slate-300 underline-offset-2 hover:text-sky-300 hover:underline">
          {t.api.link}
        </Link>
        {" · "}
        <Link href="/compare" className="text-slate-300 underline-offset-2 hover:text-sky-300 hover:underline">
          {t.compare.open}
        </Link>
      </p>
    </footer>
  );
}
