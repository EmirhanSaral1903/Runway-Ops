"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/I18nProvider";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-mono text-6xl font-black text-slate-700">404</p>
      <h1 className="mt-4 text-2xl font-bold text-white">{t.airport.notFound}</h1>
      <Link href="/" className="mt-6 inline-block text-sky-400 hover:underline">
        ← {t.airport.back}
      </Link>
    </div>
  );
}
