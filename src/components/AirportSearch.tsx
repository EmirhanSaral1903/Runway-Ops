"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/I18nProvider";
import type { AirportSummary } from "@/lib/types";

export function AirportSearch({
  autoFocus = false,
  compact = false,
  onPick,
  label,
  placeholder,
}: {
  autoFocus?: boolean;
  compact?: boolean;
  /** Called with the chosen airport instead of opening its dashboard. */
  onPick?: (a: AirportSummary) => void;
  label?: string;
  placeholder?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AirportSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/airports?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const json = (await res.json()) as { results: AirportSummary[] };
        setResults(json.results);
        setActive(0);
        setOpen(true);
      } catch {
        /* aborted or network error */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const go = (a: AirportSummary) => {
    setOpen(false);
    setQuery("");
    if (onPick) onPick(a);
    else router.push(`/airport/${a.icao}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <input
        type="search"
        role="combobox"
        aria-label={label ?? t.search.label}
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? t.search.placeholder}
        className={`w-full rounded-xl border border-slate-700 bg-slate-900/80 text-slate-100 placeholder:text-slate-400 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 ${
          compact ? "px-3 py-1.5 text-sm" : "px-5 py-4 text-lg"
        }`}
      />
      {loading && (
        <span className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-600 border-t-sky-400" />
      )}
      {open && query.trim().length >= 2 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-2 max-h-96 w-full overflow-auto rounded-xl border border-slate-700 bg-slate-900 py-1 shadow-2xl shadow-black/50"
        >
          {results.length === 0 && !loading && (
            <li className="px-4 py-3 text-sm text-slate-400">{t.search.noResults}</li>
          )}
          {results.map((a, i) => (
            <li
              key={a.icao}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                go(a);
              }}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 ${i === active ? "bg-slate-800" : ""}`}
            >
              <span className="w-12 font-mono text-sm font-bold text-sky-400">{a.icao}</span>
              <span className="w-9 font-mono text-xs text-slate-400">{a.iata ?? ""}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-100">{a.name}</span>
                <span className="block truncate text-xs text-slate-400">
                  {[a.city, a.country].filter(Boolean).join(", ")}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
