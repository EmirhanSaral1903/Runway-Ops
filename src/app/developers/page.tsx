import type { Metadata } from "next";
import { ApiDocs } from "@/components/ApiDocs";

export const metadata: Metadata = {
  title: "Public API — Runway Ops",
  description: "A free JSON API for any airport: the runway the wind favours, head- and crosswinds for every runway end, capacity in the current wind and the TAF runway forecast.",
};

export default function DevelopersPage() {
  return <ApiDocs />;
}
