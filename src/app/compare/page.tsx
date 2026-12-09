import type { Metadata } from "next";
import { Suspense } from "react";
import { getAirport } from "@/lib/airports";
import { CompareView } from "@/components/CompareView";

export const metadata: Metadata = {
  title: "Compare airports — Runway Ops",
  description: "Compare two airports side by side: runways, the runway in use in the current wind and the capacity it gives.",
};

/** The query string is per request, so it is read inside a Suspense boundary. */
export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 w-full max-w-7xl animate-pulse px-4 py-6 sm:px-6" />}>
      <Compare searchParams={searchParams} />
    </Suspense>
  );
}

async function Compare({ searchParams }: { searchParams: PageProps<"/compare">["searchParams"] }) {
  const sp = await searchParams;
  const pick = (v: string | string[] | undefined) => (typeof v === "string" ? getAirport(v) : null);
  return <CompareView a={pick(sp.a)} b={pick(sp.b)} />;
}
