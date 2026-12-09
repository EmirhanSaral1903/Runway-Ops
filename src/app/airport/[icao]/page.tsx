import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getAirport } from "@/lib/airports";
import { AirportDashboard } from "@/components/AirportDashboard";
import { DashboardSkeleton } from "@/components/DashboardSkeleton";
import { FEATURED_AIRPORTS } from "@/lib/featured";

/** Prerender popular airports at build time; others render on demand. */
export function generateStaticParams() {
  return FEATURED_AIRPORTS.map((icao) => ({ icao }));
}

export async function generateMetadata({ params }: PageProps<"/airport/[icao]">): Promise<Metadata> {
  const { icao } = await params;
  const airport = getAirport(icao);
  if (!airport) return { title: "Runway Ops" };
  return {
    title: `${airport.icao} · ${airport.name} — Runway Ops`,
    description: `Live wind, active runway, runway forecast, take-off & landing performance, capacity simulation and live traffic for ${airport.name} (${airport.icao}).`,
  };
}

/**
 * The params are read inside a Suspense boundary so the route shares one
 * instant-loading shell across all airports.
 */
export default function AirportPage({ params }: PageProps<"/airport/[icao]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Airport params={params} />
    </Suspense>
  );
}

async function Airport({ params }: { params: PageProps<"/airport/[icao]">["params"] }) {
  const { icao } = await params;
  const airport = getAirport(icao);
  if (!airport) notFound();
  return <AirportDashboard airport={airport} />;
}
