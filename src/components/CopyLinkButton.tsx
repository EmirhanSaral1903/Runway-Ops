"use client";

import { useRef, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";

/**
 * Copies a link to the current scenario. If the clipboard isn't available
 * (e.g. an insecure context), the link is shown so it can be copied by hand.
 */
export function CopyLinkButton({ getUrl }: { getUrl: () => string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | { url: string }>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copy = async () => {
    const url = getUrl();
    if (timer.current) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      timer.current = setTimeout(() => setState("idle"), 2000);
    } catch {
      setState({ url });
    }
  };

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={copy}
        className={`rounded-lg border px-3 py-1.5 text-sm transition ${
          state === "copied"
            ? "border-emerald-500/50 text-emerald-300"
            : "border-slate-700 text-slate-300 hover:border-sky-500 hover:text-sky-300"
        }`}
      >
        {state === "copied" ? `✓ ${t.share.copied}` : `🔗 ${t.share.copy}`}
      </button>
      {typeof state === "object" && (
        <input
          readOnly
          autoFocus
          value={state.url}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setState("idle")}
          aria-label={t.share.copy}
          className="absolute right-0 top-full z-10 mt-1 w-72 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
        />
      )}
    </span>
  );
}
