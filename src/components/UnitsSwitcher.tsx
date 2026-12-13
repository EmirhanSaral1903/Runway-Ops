"use client";

import { useI18n } from "@/i18n/I18nProvider";
import { parseUnits, serializeUnits } from "@/lib/units";

const OPTIONS = ["m-kt", "ft-kt", "m-kmh", "ft-kmh"] as const;
const LABELS: Record<(typeof OPTIONS)[number], string> = {
  "m-kt": "m · kt",
  "ft-kt": "ft · kt",
  "m-kmh": "m · km/h",
  "ft-kmh": "ft · km/h",
};

/** Length and speed units, next to the language switch. */
export function UnitsSwitcher() {
  const { t, units, setUnits } = useI18n();
  return (
    <select
      aria-label={t.nav.units}
      title={t.nav.units}
      value={serializeUnits(units)}
      onChange={(e) => setUnits(parseUnits(e.target.value))}
      className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs font-semibold text-slate-300 outline-none transition hover:text-slate-100 focus:border-sky-500"
    >
      {OPTIONS.map((o) => (
        <option key={o} value={o}>
          {LABELS[o]}
        </option>
      ))}
    </select>
  );
}
