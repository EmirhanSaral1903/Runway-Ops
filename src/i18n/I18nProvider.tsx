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

interface I18nContextValue {
  locale: Locale;
  t: Dictionary;
  setLocale: (l: Locale) => void;
  format: typeof format;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectLocale(): Locale {
  const fromCookie = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${LOCALE_COOKIE}=`))
    ?.split("=")[1];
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

  useEffect(() => {
    // Sync with the persisted/browser preference after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocaleState(detectLocale());
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const value = useMemo(
    () => ({ locale, t: dictionaries[locale], setLocale, format }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
