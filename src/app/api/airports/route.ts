import type { NextRequest } from "next/server";
import { searchAirports } from "@/lib/airports";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  return Response.json({ results: searchAirports(q.slice(0, 64)) });
}
