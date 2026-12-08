"use client";

import { useI18n } from "@/i18n/I18nProvider";

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
      <p>{t.footer.data}</p>
      <p className="mt-1 text-amber-500/70">{t.footer.disclaimer}</p>
    </footer>
  );
}
