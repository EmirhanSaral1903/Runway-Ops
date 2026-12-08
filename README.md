# Runway Ops

[![CI](https://github.com/EmirhanSaral1903/Runway-Ops/actions/workflows/ci.yml/badge.svg)](https://github.com/EmirhanSaral1903/Runway-Ops/actions/workflows/ci.yml)

**Airport operations dashboard: which runway is in use, and why?**

**[Live demo → runway-ops-nu.vercel.app](https://runway-ops-nu.vercel.app/)** · e.g. [Istanbul (LTFM)](https://runway-ops-nu.vercel.app/airport/LTFM), [London Heathrow (EGLL)](https://runway-ops-nu.vercel.app/airport/EGLL)

Search any of ~4,400 airports worldwide to see its runway layout on a live map, the latest METAR weather, the headwind/crosswind components on every runway end, and the recommended runway direction for current conditions. The interface is available in English and Turkish.

> ⚠️ Educational project. Not for operational or navigational use.

![Istanbul Airport (LTFM) dashboard: map, live METAR, runway diagram and the recommended runway](docs/screenshots/airport-ltfm.png)

<table>
  <tr>
    <td width="60%"><img src="docs/screenshots/home.png" alt="Home page with airport search" /></td>
    <td width="40%" rowspan="2"><img src="docs/screenshots/mobile-egll.png" alt="London Heathrow on a phone" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/airport-ltfm-tr.png" alt="Turkish interface" /></td>
  </tr>
</table>

## Features

- **Airport search** by ICAO, IATA, name or city. Diacritic-insensitive, so `istanbul` matches `İstanbul`.
- **Interactive map** (MapLibre GL). Runways are drawn at their true width from threshold coordinates, and the active runways are highlighted.
- **Live METAR** from aviationweather.gov: wind, gusts, temperature, QNH, visibility, clouds and flight category. It is cached server-side for 5 minutes and auto-refreshed on the client.
- **Runway analysis:**
  - headwind, tailwind and crosswind for each runway end, including gusts
  - crosswind/tailwind limit checks
  - the recommended runway, plus every parallel runway used in the same direction (e.g. LTFM 16L/16R/17L/17R/18)
- **Runway diagram:** a north-up SVG schematic with a wind arrow.
- **Live traffic (ADS-B)** within 25 NM:
  - aircraft drawn on the map, rotated to their track and coloured by what they're doing; they move smoothly between 15-second polls by dead reckoning
  - each aircraft is classified as **on final approach** (with the runway and distance to the threshold), **departing**, **rolling on a runway**, on the ground, or just passing by
  - **observed vs recommended:** the runway ends actually in use are compared with the wind-based recommendation, which shows when controllers pick a runway for other reasons (noise abatement, traffic flow, a tailwind within limits)
- **Bilingual UI (EN/TR):** the choice is persisted in a cookie and defaults to the browser language.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components, Partial Prerendering) |
| Language | TypeScript |
| UI | React 19, Tailwind CSS 4 |
| Map | MapLibre GL + OpenFreeMap vector tiles (no API key) |
| Tests | Vitest |

## Architecture

```
scripts/build-airports.ts   OurAirports CSV → compact JSON (src/data/airports.json)
src/lib/
  wind.ts                   wind component maths, runway ranking, parallel-runway grouping
  airports.ts               in-memory airport index + search (server-only)
  weather.ts                METAR fetch with `use cache` (5 min)
  traffic.ts                runway-use detection: approach/departure/roll classification
  adsb.ts                   ADS-B providers (adsb.lol → OpenSky fallback), cached 15 s
  geo.ts                    local planar projection for runway geometry
src/app/
  page.tsx                  home (search + featured airports, static)
  airport/[icao]/page.tsx   dashboard (12 popular airports prerendered, others on demand)
  api/airports              search endpoint
  api/metar/[icao]          cached METAR proxy
  api/traffic/[icao]        cached ADS-B proxy
src/i18n/                   typed EN/TR dictionaries + client provider
```

### Notes

- **Runway headings come from the threshold geometry, not the published value.** While building the data set I found that the `heading_degT` field in OurAirports is missing, or more than 5° off the threshold geometry, for about 2% of runways (128 of 6,404). For example, LTFM lists 174° for runways that are geometrically 179°. A unit test guards this.
- **Variable winds (VRB)** are treated as a worst case: full speed as both crosswind and tailwind.
- **Calm winds** (< 3 kt) prefer the longest runway.
- **How runway use is detected:** each aircraft's position is projected into every runway end's frame (distance along the extended centreline and offset from it):
  - **Arrival:** before the threshold, aligned within 20°, close to the centreline, below a generous 3° glide-path envelope, and not climbing.
  - **Departure:** beyond the far end, aligned, and climbing.
  - **Parallel runways:** when several runway ends match, the one with the smallest lateral offset wins. This separates parallels such as LTFM 16R/16L.
- **Two ADS-B sources:** adsb.lol is tried first (no key, open data). OpenSky Network is the automatic fallback, which also helps on networks that filter adsb.lol.

## Getting started

```bash
npm install
npm run dev          # http://localhost:3000
```

| Script | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm test` | Run unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run data:build` | Re-download and rebuild the airport/runway data set |
| `npm run screenshots` | Re-capture the README screenshots (needs Chrome or Edge) |

## Roadmap

- [x] Airport search, map and runway diagram
- [x] Live METAR and active runway recommendation
- [x] Live aircraft (ADS-B) and observed runway-use detection
- [ ] Takeoff/landing distance calculator (aircraft type, weight, density altitude, runway condition)
- [ ] Runway capacity and delay simulation
- [x] Deployment (Vercel)
- [x] Screenshots and CI (GitHub Actions)

## Data sources

- Airports and runways: [OurAirports](https://ourairports.com/data/) (public domain)
- Weather: [aviationweather.gov](https://aviationweather.gov/data/api/) METAR API
- Live aircraft: [adsb.lol](https://adsb.lol/) (ODbL) and [OpenSky Network](https://opensky-network.org/)
- Map tiles: [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles, © OpenStreetMap contributors
