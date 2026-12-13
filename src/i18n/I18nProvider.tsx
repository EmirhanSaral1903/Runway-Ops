"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  dictionaries,
  format,
  isLocale,
  type Dictionary,
  type Locale,
} from "./dictionaries";
import {
  DEFAULT_UNITS,
  UNITS_COOKIE,
  formatLength,
  formatSpeed,
  parseUnits,
  serializeUnits,
  speedLabel,
  type Units,
} from "@/lib/units";

interface I18nContextValue {
  locale: Locale;
  t: Dictionary;
  setLocale: (l: Locale) => void;
  format: typeof format;
  /** Display units (cookie-backed, like the language). */
  units: Units;
  setUnits: (u: Units) => void;
  /** A speed in knots, shown in the chosen unit: "12 kt" / "22 km/h". */
  spd: (kt: number) => string;
  /** The chosen speed unit's label: "kt" / "km/h". */
  spdUnit: string;
  /** A length in feet, shown in the chosen unit (optionally with the other one in brackets). */
  len: (ft: number, both?: boolean) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.split("=")[1];
}

function detectLocale(): Locale {
  const fromCookie = readCookie(LOCALE_COOKIE);
  if (isLocale(fromCookie)) return fromCookie;
  const fromBrowser = navigator.language.slice(0, 2).toLowerCase();
  return isLocale(fromBrowser) ? fromBrowser : DEFAULT_LOCALE;
}

/**
 * Client-side i18n. The locale is stored in a cookie so it persists between
 * visits; on first visit it follows the browser language.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);
  const [units, setUnitsState] = useState<Units>(DEFAULT_UNITS);

  useEffect(() => {
    // Sync with the persisted/browser preference after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocaleState(detectLocale());
    // Keep the same object when nothing changed, so the page doesn't re-render for nothing.
    const saved = parseUnits(readCookie(UNITS_COOKIE));
    setUnitsState((prev) => (prev.length === saved.length && prev.speed === saved.speed ? prev : saved));
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const setUnits = useCallback((u: Units) => {
    setUnitsState(u);
    document.cookie = `${UNITS_COOKIE}=${serializeUnits(u)}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const value = useMemo(
    () => ({
      locale,
      t: dictionaries[locale],
      setLocale,
      format,
      units,
      setUnits,
      spd: (kt: number) => formatSpeed(kt, units.speed),
      spdUnit: speedLabel(units.speed),
      len: (ft: number, both = false) => formatLength(ft, units.length, locale, both),
    }),
    [locale, setLocale, units, setUnits],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
