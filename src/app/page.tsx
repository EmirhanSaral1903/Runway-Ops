import { getAirport, getStats, toSummary } from "@/lib/airports";
import { FEATURED_AIRPORTS } from "@/lib/featured";
import { HomeView } from "@/components/HomeView";

export default function HomePage() {
  const featured = FEATURED_AIRPORTS.map(getAirport)
    .filter((a) => a !== null)
    .map((a) => ({ ...toSummary(a), runways: a.runways.length }));
  return <HomeView featured={featured} stats={getStats()} />;
}
