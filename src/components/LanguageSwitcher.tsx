"use client";

import { useI18n } from "@/i18n/I18nProvider";
import { LOCALES } from "@/i18n/dictionaries";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      role="radiogroup"
      aria-label={t.nav.language}
      className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-xs font-semibold"
    >
      {LOCALES.map((l) => (
        <button
          key={l}
          role="radio"
          aria-checked={locale === l}
          onClick={() => setLocale(l)}
          className={`rounded-md px-2.5 py-1 uppercase transition-colors ${
            locale === l ? "bg-sky-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
