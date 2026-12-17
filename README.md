# Runway Ops

[![CI](https://github.com/EmirhanSaral1903/Runway-Ops/actions/workflows/ci.yml/badge.svg)](https://github.com/EmirhanSaral1903/Runway-Ops/actions/workflows/ci.yml)
![Unit tests](https://img.shields.io/badge/unit%20tests-144-brightgreen)
![E2E tests](https://img.shields.io/badge/e2e%20tests-Playwright-2EAD33)
![Lighthouse accessibility](https://img.shields.io/badge/Lighthouse%20a11y-100-brightgreen)

**Airport operations dashboard: which runway is in use, why, can my aircraft use it, and how much traffic can it take?**

**[Live demo → runway-ops-nu.vercel.app](https://runway-ops-nu.vercel.app/)** · e.g. [Istanbul (LTFM)](https://runway-ops-nu.vercel.app/airport/LTFM), [Sabiha Gökçen (LTFJ)](https://runway-ops-nu.vercel.app/airport/LTFJ), [London Heathrow (EGLL)](https://runway-ops-nu.vercel.app/airport/EGLL)

Runway Ops brings six things together for any of ~4,400 airports worldwide:

1. **Wind & active runway:** the latest METAR is broken down into headwind, tailwind and crosswind for every runway end, and the best runway direction is recommended.
2. **Runway forecast:** the official TAF is turned into an hour-by-hour runway direction, showing when a runway change is expected.
3. **Live traffic:** ADS-B aircraft are drawn on the map, and each one is classified as arriving, departing or rolling. This shows which runways are *actually* in use, which is then compared with the recommendation. Go-arounds are detected while the page is open.
4. **Take-off & landing performance:** a calibrated physics model works out whether a given aircraft type and weight fits each runway in the current weather.
5. **Capacity & delay simulation:** an event-driven queue model with ICAO wake-turbulence separation shows how many movements per hour the runways in use can handle and how delays build up as demand grows. Fed with the TAF, it also shows how capacity will change hour by hour.
6. **Bilingual interface:** English and Turkish.

The modules are connected:

- Click an aircraft on the map to open the performance calculator for its type, set to landing or take-off on the runway it is using.
- The capacity simulation can take its demand from the live traffic.
- Performance and capacity scenarios can be shared as links, and every page has its own social preview image.
- Any two airports can be compared side by side.
- Everything is also available as a free [JSON API](https://runway-ops-nu.vercel.app/developers).

> ⚠️ Educational project. Not for operational, navigational or flight-planning use.

![Demo: searching for Istanbul, the dashboard with live traffic, opening the performance calculator from an aircraft, a snow-covered runway, the hourly capacity forecast, the 24-hour wind history, the capacity simulation with a runway closure, copying a share link, comparing two airports and switching to Turkish](docs/demo.gif)

📄 **Case study:** [the problem, the approach, the hard parts and the results](docs/case-study.md) · [Türkçe](docs/case-study.tr.md)

## Contents

- [How to use the site](#how-to-use-the-site)
- [Features](#features)
- [How it was built, step by step](#how-it-was-built-step-by-step)
- [How it works](#how-it-works)
- [Tech stack & architecture](#tech-stack--architecture)
- [Getting started](#getting-started)
- [Roadmap](#roadmap)
- [Data sources](#data-sources)
- [Türkçe özet](#türkçe-özet)

---

## How to use the site

### 1. Find an airport

Type an ICAO code (`LTFM`), IATA code (`IST`), airport name, city or country into the search box. Matching ignores accents and Turkish characters, so `istanbul` finds `İstanbul`. Turkish and older city names (`Londra`, `Münih`, `Bombay`), metropolitan codes (`NYC`, `LON`) and country names in English or Turkish (`Germany`, `Almanya`) work too. You can also pick one of the popular airports below the search box.

![Searching for "istanbul" shows Istanbul's airports](docs/screenshots/guide-1-search.png)

### 2. Read the overview

The airport page opens with:

- **Map (left):** runways drawn at their true size. Runways in use for the current wind are highlighted green, with dashed lines showing the final approach paths. Live aircraft are drawn as plane icons; click one for its details.
- **Current weather (top right):** the decoded METAR (wind, gusts, temperature, QNH, visibility, clouds, flight category) plus the raw report. It refreshes every 5 minutes.
- **Runway diagram (bottom right):** a north-up schematic with an arrow showing where the wind blows from.

![Amsterdam Schiphol overview: map, weather and runway diagram](docs/screenshots/guide-2-overview.png)

### 3. See which runways are actually in use

The **Live traffic** panel lists aircraft within 25 NM and what each one is doing: on approach to a specific runway (with its distance to the threshold), departed from a runway, rolling on a runway, on the ground, or just passing by.

**Observed runway use** counts arrivals and departures per runway end and compares them with the wind-based recommendation (*matches / partly matches / opposite*). When they disagree, it is usually because controllers chose the runway for noise abatement, traffic flow, or a tailwind that is still within limits.

Aircraft whose type the calculator models (A320/A321 family, 737, A220, E-Jets, A330, A350, 787, 777) get a **Performance →** button, both in this table and in the map popup. It opens the take-off & landing calculator for that aircraft:

- **Type:** its ADS-B type is matched to the closest model (e.g. `A321` → A321neo, `B39M` → 737 MAX 8).
- **Mode:** arrivals open on the landing tab, everything else on take-off.
- **Runway:** the runway the aircraft is using is selected.

Mass isn't broadcast over ADS-B, so it starts at a typical value.

**Go-arounds (last hour)** lists aircraft that were on a short final (within 4 NM and below 1,500 ft) and then climbed away without landing, with the runway, the lowest height seen and the time. Detection runs in the browser on the 15-second updates, so it only covers the time the page has been open.

![Live traffic at Istanbul: aircraft classified by runway, compared with the wind-based recommendation](docs/screenshots/guide-3-traffic.png)

**Arrival sequence** puts inbound aircraft in their estimated landing order, with each one's ICAO wake category (Light, Medium, Heavy, Super), its time to touchdown, and the gap to the aircraft ahead. Each gap is compared with the spacing the follower needs: the wake minimum or 3 NM radar separation. Pairs that are closer are highlighted, since controllers will have to slow them down or extend their path. Only aircraft within 25 NM are visible, so the list covers roughly the next 10–15 minutes.

![Arrival sequence at Heathrow: landing order, wake categories and the gap to the aircraft ahead](docs/screenshots/guide-3b-sequence.png)

**Quiet hour? Use the demo.** Live traffic depends on the time of day: at night even Heathrow is almost empty. The [demo](https://runway-ops-nu.vercel.app/airport/EGLL?demo=1) (`/airport/EGLL?demo=1`, also linked from the home page and from quiet airports) replays ten minutes of a busy evening at Heathrow in a loop. The METAR and TAF from the same moment come with it, so every panel works as if it were live. A purple banner marks the demo, and one click returns to live data.

![Demo mode: the recorded busy hour at Heathrow, marked by a banner](docs/screenshots/guide-3c-demo.png)

### 4. Check the runway analysis

Every runway end is ranked against the wind:

- runway ends inside the crosswind (25 kt) and tailwind (10 kt) limits come first
- then the strongest headwind
- then the longest runway

The recommended end is highlighted, along with any parallel runways used in the same direction. Ends outside the limits are flagged.

![Runway analysis table with headwind, tailwind and crosswind per runway end](docs/screenshots/guide-4-runways.png)

### 5. See when the runway will change

**Runway forecast (TAF)** uses the airport's official terminal forecast (TAF). It works out the prevailing wind for each hour, runs it through the same runway analysis as the METAR, and shows the result as an hour-by-hour strip:

- **Each hour shows** its UTC time, a wind arrow, the wind (e.g. `320/20G30`) and the runway end that would be in use.
- **Colour:** the same direction as now is green, a different direction is amber, and no runway within limits is red.
- **Markers:** a dashed border marks a BECMG change in progress; ▲ marks a temporary (TEMPO/PROB) wind that could push the runway out of limits.
- **The headline** names the next runway change and its time, followed by any later changes.
- **Alerts:** *Alert me about runway changes* sends a browser notification 30 minutes before a forecast runway change, and when the wind changes the runway in use. It works only while the page is open, the setting is kept per airport, and nothing is sent to a server.

The raw TAF is one click away. In the example below, Denver is expected to turn from 16R to 25 at 15Z, and then to 34L at 17Z when the wind strengthens to 320°/20 kt gusting 30.

![Runway forecast at Denver: hour-by-hour strip with two expected runway changes](docs/screenshots/guide-4b-forecast.png)

**Runway capacity by hour** runs each forecast hour's runways and headwind through the capacity simulation (short-haul fleet, balanced arrivals and departures, 3 NM radar minimum). An hour with a runway change loses 15 minutes while traffic turns around, and an hour with no runway within limits has no capacity. The summary names the lowest hour. In the Denver example below, the dip at 04Z is the change to 16R, and capacity falls from 18Z, when the forecast wind leaves fewer runways usable.

![Runway capacity by hour at Denver: about 170 movements an hour, a dip at the runway change and a drop from 18Z](docs/screenshots/guide-4d-capacity-forecast.png)

**Delay outlook if current demand continued** takes the demand measured from live traffic and runs it through each forecast hour's runways in the queue simulation. Each hour shows the average delay: green under 4 minutes, amber under 10, red above. A runway-change hour has to fit the same traffic into 45 minutes, and an hour with no runway within limits is marked as such. Real demand changes through the day, so this shows where the *runways*, not the schedule, would cause delays. In the example below, Hong Kong at about 48 arrivals an hour would see around 7 minutes of average delay all day.

![Delay outlook at Hong Kong: about 7 minutes of average delay every hour at 48 arrivals an hour](docs/screenshots/guide-4e-delay-outlook.png)

**Last 24 hours** looks back instead. Every METAR from the past day goes through the same analysis and tower-style rules:

- **Summary:** the number of runway changes, since when the current direction has been favoured, the strongest wind or gust, and the prevailing wind.
- **Runway direction:** a 24-hour bar coloured by direction (green = same as now), with every change listed.
- **Wind speed:** wind and gusts over the day.
- **Wind rose:** how often the wind blew from each direction, split by speed.

In the example below, Istanbul kept runway 27 all day under a south-westerly wind.

![Last 24 hours at Istanbul: no runway change, wind and gust chart, and a wind rose dominated by south-westerly winds](docs/screenshots/guide-4c-history.png)

### 6. Calculate take-off performance

In **Take-off & landing performance**:

1. Choose an **aircraft type** (A320neo, A321neo, 737-800, 737 MAX 8, A220-300, E190, A330-300, A350-900, 787-9, 777-300ER).
2. Set the **take-off mass** with the slider (empty weight → MTOW).
3. Choose the **runway** (it defaults to the recommended one) and the **runway condition** (dry / wet / snow / ice).
4. Temperature, QNH and wind are **filled in from the METAR**; change any of them to try "what if" scenarios. *Reset to METAR* brings the live values back.

The result card shows the **distance required vs. available** with a verdict:

| Verdict | Margin |
| --- | --- |
| **OK** | 10% or more spare runway |
| **Marginal** | 0–10% spare |
| **Too short** | not enough runway |

It also shows:

- V-speeds (VR / V2 as indicated airspeed)
- density altitude and pressure altitude
- the wind component and runway slope
- the **maximum take-off mass** this runway allows

The table underneath repeats the calculation for every runway end; click a row to select it.

![Take-off calculation for a Boeing 737-800 at Sabiha Gökçen](docs/screenshots/guide-5-takeoff.png)

### 7. Calculate landing performance

Switch to the **Landing** tab. The calculator now uses landing mass (up to MLW), shows VREF, and measures against the **landing distance available**, which is shortened by any displaced threshold. Contaminated runways (snow, ice) make the required distance much longer.

![Landing calculation on a snow-covered runway, Turkish interface](docs/screenshots/guide-6-landing-tr.png)

### 8. Simulate runway capacity and delays

**Runway capacity & delay simulation** shows how much traffic the runways in use can take.

1. Set the **arrival and departure demand** per hour. Traffic arrives at random (Poisson), so every run looks like a real, uneven hour.
2. Choose a **fleet mix**. More heavy and super aircraft mean longer wake-turbulence separation, and so lower capacity.
3. The **headwind on final** comes from the METAR. A stronger headwind slows aircraft over the ground, which stretches the time between arrivals.
4. Choose the **radar minimum** (3 NM or 2.5 NM).
5. Give each runway a **role**: mixed, arrivals only or departures only. Parallel runways closer than 760 m are combined into one.

The results:

- **Average delay**, with a low / moderate / severe label
- **Runway capacity:** the throughput when there is always traffic waiting
- **Practical capacity:** the demand at which the average delay reaches 4 minutes
- arrival and departure delays, and the 95th-percentile delay
- **Aircraft waiting over 3 hours**
- **Average delay vs. demand:** the classic "hockey stick" curve that shoots up near capacity
- a **runway timeline** of each landing and take-off

**Use live demand** fills both sliders with an estimate from the live ADS-B traffic:

- **Arrivals:** aircraft that could land within the next 10 minutes.
- **Departures:** departures seen climbing out over the last 10 minutes.

*New random traffic* re-runs the same hour with different traffic. In the example below, Heathrow uses one runway for arrivals and one for departures. A demand of 78 movements/h against a capacity of 85/h already causes about 7 minutes of average delay, and the arrival queue keeps growing.

![Capacity simulation at London Heathrow: queue over time, delay vs. demand curve and runway timeline](docs/screenshots/guide-7-capacity.png)

**Close runways** answers "what if this runway is closed for maintenance?". Click a runway to close it:

- **If a runway in the same direction stays open,** traffic stays on it.
- **Otherwise** traffic moves to the best open runway for the current wind. The panel shows its headwind and crosswind and warns if none is within limits.
- **The impact box** compares capacity and average delay with all runways open. It turns green when the closure actually helps, which can happen when the wind-based choice was a single runway and traffic moves to parallels.

Closures are part of the share link. In the example, closing 09L/27R at Heathrow cuts capacity from 84/h to 63/h, and the average delay rises from 2.4 to 11.8 minutes.

![Heathrow with 09L/27R closed: capacity 84 → 63/h, average delay 2.4 → 11.8 min](docs/screenshots/guide-7b-closure.png)

### 9. Share a scenario

The performance and capacity panels both have a **Copy link** button. The link holds every input of that panel:

- **Performance:** take-off or landing, aircraft, mass, runway, runway condition, temperature, QNH and wind.
- **Capacity:** demand, fleet mix, headwind, radar minimum, runway roles and the random-traffic seed.

Opening the link fills the panel with the same values and scrolls to it, so the other person sees exactly the same result. Weather values are stored too, so the result doesn't change when the METAR does. Two examples:

- [Boeing 737-800 landing on a wet runway 24L at Sabiha Gökçen](https://runway-ops-nu.vercel.app/airport/LTFJ?mode=landing&ac=B738&mass=60000&rwy=24L&cond=wet&oat=25&qnh=1009&wdir=240&wspd=12#performance)
- [Heathrow with 40 arrivals and 38 departures an hour](https://runway-ops-nu.vercel.app/airport/EGLL?arr=40&dep=38&fleet=hub&radar=2.5&seed=3#capacity)

When a page is shared on social media or in a chat app, a preview card is shown: the airport, its runway facts and a sketch of its runway layout.

![Social preview card for Istanbul Airport: ICAO and IATA codes, name, runway count, longest runway, elevation and a runway sketch](docs/screenshots/social-preview-ltfm.png)

### 10. Switch language and units, or use it on a phone

The **EN / TR** switch in the header changes the whole interface. The choice is stored in a cookie; the first visit follows the browser language. Next to it, the **units** menu switches lengths between metres and feet and speeds between knots and km/h (runway lengths, elevation, distances, wind and aircraft speeds). Altitudes and cloud bases stay in feet, as everywhere in aviation, and the calculator inputs stay in knots. The layout adapts to phones. The map starts as a light preview (runways, approach lines and live aircraft drawn as SVG). On a phone the **Interactive map** button loads the full map; on a larger screen it loads by itself as soon as you move the mouse, scroll or press a key. This keeps about 1 MB of map code and WebGL work off the page until someone is there to use it.

<table>
  <tr>
    <td width="60%"><img src="docs/screenshots/airport-ltfm-tr.png" alt="Turkish interface" /></td>
    <td width="40%"><img src="docs/screenshots/mobile-egll.png" alt="London Heathrow on a phone" /></td>
  </tr>
</table>

### 11. Compare two airports

**⇄ Compare** on any dashboard opens [`/compare`](https://runway-ops-nu.vercel.app/compare?a=LTFM&b=EGLL) with that airport filled in; pick the other one with the search box. The table shows, for both airports at once:

- the number of runways, the longest runway and the elevation
- the current wind, the runway the wind favours, and its headwind and crosswind
- how many of the runways in use are independent, and the capacity they give in this wind

The better value is highlighted, **Swap** flips the columns, and the URL (`?a=LTFM&b=EGLL`) can be shared.

Below the table, **Capacity over the next 24 hours** puts both airports' TAF-based hourly capacity on one chart, so you can see which one has a runway change or a wind problem coming and when.

![Istanbul and Heathrow compared: runways, wind, runway in use and capacity](docs/screenshots/guide-8-compare.png)

### 12. Use the public API

[`/developers`](https://runway-ops-nu.vercel.app/developers) documents a free JSON API: `GET /api/v1/runway/{icao}` returns the airport and its runways, the latest METAR, the runway the wind favours with head-, cross- and tailwind for every end, capacity in the current wind, and the TAF runway forecast with hourly capacity. No key is needed, CORS is open, and responses are cached for about 5 minutes. For example: [`/api/v1/runway/LTFM`](https://runway-ops-nu.vercel.app/api/v1/runway/LTFM).

An **OpenAPI 3.1 description** is at [`/api/v1/openapi.json`](https://runway-ops-nu.vercel.app/api/v1/openapi.json), so tools such as Postman or Swagger UI can read the API directly.

To show the runway in use on another site, embed the **runway card**: `<iframe src="https://runway-ops-nu.vercel.app/embed/LTFM?lang=en&theme=dark" width="320" height="200" style="border:0"></iframe>`. It shows the runways in use, wind, capacity and the next forecast change. It takes `lang`, `units` and `theme` options, uses no JavaScript and reloads every 5 minutes.

![The embeddable runway card in dark and light themes, with its iframe snippet](docs/screenshots/guide-9b-embed.png)

![The API documentation page: endpoint, fields, an example response and a JavaScript snippet](docs/screenshots/guide-9-api.png)

---

## Features

- **Airport search** over 4,439 airports and 6,404 runways:
  - accent-insensitive and ranked, with exact ICAO/IATA matches first
  - Turkish and older city names, metro codes, and country names in English or Turkish
- **Interactive map** (MapLibre GL, OpenFreeMap tiles):
  - runways at their true width
  - active runways and approach paths highlighted
  - live aircraft rotated to their track
- **Live METAR:** cached on the server for 5 minutes and refreshed in the browser.
- **Runway analysis:**
  - headwind, tailwind and crosswind for each runway end, including gusts
  - limit checks
  - the recommended runway plus parallel runways used in the same direction
- **Runway diagram:** an SVG schematic with a wind arrow.
- **Last 24 hours:** runway-direction timeline, wind and gust chart, and wind rose from the past day's METARs.
- **Runway forecast from the TAF:**
  - an hour-by-hour runway direction and the expected change times
  - BECMG transitions and TEMPO/PROB warnings
  - tower-like rules for keeping the runway in use
- **Live ADS-B traffic:**
  - arrival, departure and runway-roll detection
  - runway use observed from traffic compared with the wind-based recommendation
  - smooth movement between 15-second updates
  - go-around detection
  - arrival sequence with wake-category spacing
- **Runway change alerts:** browser notifications before a forecast runway change.
- **Demo mode:** a recorded busy hour at Heathrow, replayed with its weather, for visitors at quiet times.
- **Take-off & landing calculator:**
  - 10 aircraft types; mass, runway, runway condition, temperature, QNH and wind as inputs
  - required vs. available distance, V-speeds and density altitude
  - maximum take-off mass, and results for every runway end
- **Runway capacity & delay simulation:**
  - an event-driven model with ICAO wake-turbulence separation; demand, fleet mix, headwind, radar minimum and runway roles as inputs
  - capacity and practical capacity, delay statistics
  - three charts: queue over time, delay vs. demand, runway timeline
  - runway closure scenario with its impact on capacity and delay
  - hourly capacity forecast from the TAF
  - delay outlook: today's demand through each forecast hour's runways
- **Airport comparison:** two airports side by side, with runways, current runway use and capacity.
- **Linked modules:**
  - aircraft on the map or in the traffic table → performance calculator for that type and runway
  - live ADS-B demand → capacity simulation
- **Shareable scenarios:** a *Copy link* button stores the performance or capacity inputs in the URL.
- **Social preview images:** generated per airport (runway sketch and facts) and for the home page.
- **Public JSON API** (`/api/v1/runway/{icao}`) with a documentation page, an OpenAPI 3.1 description and an embeddable runway card.
- **English / Turkish** throughout, with metres or feet and knots or km/h.
- **Tested & automated:**
  - 144 unit tests (Vitest) for the domain logic
  - 23 end-to-end tests (Playwright) with mocked weather and traffic
  - Lighthouse CI on every push
  - GitHub Actions runs lint → typecheck → unit tests → build → end-to-end tests → Lighthouse; deployed on Vercel

---

## How it was built, step by step

The project was built in stages. Each stage was committed and deployed separately.

### Step 1 — Airport & runway data

`scripts/build-airports.ts` downloads the [OurAirports](https://ourairports.com/data/) CSVs and builds a compact JSON file (`src/data/airports.json`):

- It keeps large and medium airports with paved, open runways.
- It drops closed runways, helipads and water runways.

> **Finding:** the published `heading_degT` field is missing, or more than 5° off the real geometry, for about 2% of runways (128 of 6,404). For example, LTFM lists 174° for runways that are actually 179°. Headings are therefore **computed from the threshold coordinates**, and a unit test guards this.

### Step 2 — Wind maths & runway recommendation

`src/lib/wind.ts` breaks the wind into components for each runway end:

- headwind = V·cos θ
- crosswind = V·sin θ

The gust is used for the limit checks. Runway ends are then ranked: within limits → strongest headwind → longest. Special cases:

- **Variable wind (VRB):** treated as the worst case, i.e. full speed as both crosswind and tailwind.
- **Calm wind (< 3 kt):** the longest runway is preferred.
- **Parallel runways** within 10° of the best one are activated together. For example, at LTFM 16L/16R/17L/17R/18 are all in use.

### Step 3 — Dashboard, map & diagram

The airport page is built with the Next.js 16 App Router:

- Popular airports are prerendered; other airports are rendered on demand.
- METAR is fetched through a cached route (`"use cache"`, 5 min).
- The map uses MapLibre GL with free OpenFreeMap vector tiles, so no API key is needed.
- The runway diagram is a hand-built SVG.

> **Fixes along the way:**
> - The MapLibre web worker didn't load under Turbopack, so it is now copied to `public/` and registered explicitly.
> - The map's `load` event sometimes never fired because one tile source stalled, so the code listens for `style.load` instead.
> - Floating-point differences between server and client caused a hydration mismatch in the SVG, so coordinates are now rounded.

### Step 4 — English / Turkish interface

All text lives in typed dictionaries (`src/i18n/dictionaries.ts`). The Turkish dictionary must have exactly the same shape as the English one, so a missing translation is a compile error. The selected language is stored in a cookie.

### Step 5 — Deployment, CI & screenshots

- **Deployment:** Vercel at [runway-ops-nu.vercel.app](https://runway-ops-nu.vercel.app/).
- **CI:** a GitHub Actions workflow runs `lint → typecheck → test → build` on every push.
- **Screenshots:** `scripts/screenshots.mjs` drives headless Chrome/Edge directly over the DevTools Protocol, with no extra dependencies. It produces every image in this README, including the step-by-step guide shots, which it creates by typing in the search box and changing calculator inputs.

> **Fixes:**
> - The first Vercel build failed because the empty `public/` folder wasn't in git.
> - On phones the page was 618 px wide instead of 375 px; an implicit grid column was the cause.
> - The wind arrow overlapped runway labels in the diagram.

### Step 6 — Live ADS-B traffic & runway-use detection

`src/lib/adsb.ts` fetches aircraft within 25 NM:

- It tries [adsb.lol](https://adsb.lol/) first and falls back to [OpenSky](https://opensky-network.org/).
- Responses are cached for 15 s so that many visitors share one upstream request.

`src/lib/traffic.ts` then classifies each aircraft against every runway (see [How it works](#runway-use-detection)).

> **Findings & fixes:**
> - **Both providers sometimes time out from cloud servers.** The error is now returned (not thrown) with a reason per provider, failures are cached for only ~3 s, and the browser retries after 4 s.
> - **Some "aircraft" were ground stations.** Feeders report airport towers and vehicles, so ADS-B category `C*` and types such as `TWR` are filtered out.
> - **The panel said 1.9 NM while the map showed ~0.4 NM.** Position reports turned out to be 37–57 s old. Each aircraft is now dead-reckoned to its estimated current position before it is classified, and reports older than 45 s are dropped.
>
> **Real-world check:** at Istanbul, arrivals on 17L/16R and departures from 17L matched the wind-based recommendation.

### Step 7 — Take-off & landing performance calculator

`src/lib/performance.ts` combines a first-principles model with per-type calibration (details below), and `src/components/PerformancePanel.tsx` provides the interactive UI. The model is covered by tests:

- calibration reproduces each type's reference values
- hot & high, tailwind, uphill slope and contaminated runways make the distance longer
- a headwind makes it shorter
- the maximum-mass search returns a mass that actually fits

### Step 8 — Runway capacity & delay simulation

`src/lib/capacity.ts` is a discrete-event simulation of runway queues, and `src/components/CapacityPanel.tsx` adds the interactive panel with hand-built SVG charts. The chart colours were checked with a colour-blindness validator, and every chart has a hover tooltip.

The tests check that:

- wake separation and the 2 NM departure-release rule are applied
- a headwind reduces capacity
- a second runway raises capacity
- delay grows sharply as demand nears capacity
- results are reproducible for a given random seed

> **Findings & fixes:**
> - **Capacity came out too low at first.** In the first version every flight was "ready" at time 0, so departures never got a gap and only left once all arrivals had landed. A steady stream of over-demand fixed this.
> - **Crossing runways were merged.** An early grouping rule combined crossing runways at Amsterdam because they intersect. Now only parallel runways are grouped.
> - **Hydration mismatch.** As with the runway diagram, floating-point differences between server and browser produced different SVG attributes, so chart coordinates are rounded.
> - **Demand moved with the settings.** The default demand was derived from the current capacity, so changing a runway's role also changed the demand. It now comes from a fixed baseline.
>
> **Sanity check:** a single runway gives about 43 arrivals/h on its own, 46 departures/h on its own, or 66 movements/h in mixed mode. These are realistic orders of magnitude. A 25 kt headwind lowers the mixed figure to about 57/h.

### Step 9 — Runway forecast from the TAF

`src/lib/taf.ts` normalises the aviationweather.gov TAF JSON (base, FM, BECMG, TEMPO and PROB groups; VRB winds) and builds the hourly runway forecast. The TAF is fetched through a cached route (`/api/taf/[icao]`, 30 min). `src/components/ForecastPanel.tsx` shows the strip.

> **Finding:** simply running every hour through the runway recommendation gave unrealistic results.
> - **Calm or variable wind** made the forecast jump to the longest runway. For example, Denver's `VRB06KT` flipped the flow back to 16R.
> - **Every small wind shift** turned traffic around.
>
> Real towers keep the runway in use while it stays comfortable. A tower-style hysteresis was therefore added (see *How it works*), and tests cover both keeping and switching. With it, Denver's TAF gives two sensible changes instead of three.

### Step 10 — Linking the modules

The four modules were built separately. This step makes them work as one system.

- **Aircraft → performance:**
  - `matchAircraftType` (`src/lib/aircraft.ts`) maps ADS-B type designators to the closest modelled type.
  - The map popup and the traffic table open the calculator with that type, the right tab and the runway in use. The panel is remounted with a new `key`, so the request only seeds its initial state.
- **Live traffic → capacity** (`src/lib/traffic.ts`):
  - `inboundEtaMin` estimates when each inbound aircraft could land: straight-line distance + 20% for vectoring, at its ground speed. Aircraft that are climbing, too high or flying away are excluded.
  - Aircraft that could land within 10 minutes give the arrival rate.
  - The dashboard keeps a log of when each departure was first seen; `estimateDepartureRate` turns it into departures per hour.

> **Design note:** the departure log is updated inside the traffic-polling callback rather than in an effect, which keeps React's "no state updates in effects" and "no refs during render" lint rules happy.

### Step 11 — Shareable scenario links & social preview images

- **Scenario links** (`src/lib/scenario.ts`):
  - `performanceQuery` / `capacityQuery` turn a panel's inputs into short query parameters (`?mode=landing&ac=B738&mass=60000…`).
  - `parseScenario` reads them back strictly: unknown aircraft, conditions or fleet mixes are dropped, and numbers are clamped to the ranges the panels accept, so a hand-edited link can't break a panel. Tests include a full round trip.
  - The panels seed their initial state from the scenario, the same way an aircraft click does.
- **Keeping the pages prerendered:** `useSearchParams` would make the whole dashboard render on the client. The dashboard reads `window.location.search` with `useSyncExternalStore` instead, with an empty server snapshot. The prerendered HTML stays the same, and the two panels are remounted with the shared values right after hydration. The page then scrolls to `#performance` or `#capacity`.
- **Copy link** uses the Clipboard API. When it isn't allowed, the link is shown in a text box to copy by hand.
- **Social preview images** (`opengraph-image.tsx`, `src/lib/og/card.tsx`):
  - Generated with `next/og`.
  - The airport card shows the codes, name, runway count, longest runway, elevation and a runway sketch drawn from the runway coordinates.
  - The 12 popular airports' cards are built at build time; the others are generated on demand.
  - `metadataBase` in the root layout makes the image URLs absolute; `summary_large_image` is used for X/Twitter.

> **Finding:** the image renderer doesn't support SVG `<text>`, so the north marker on the runway sketch is drawn as a path.

### Step 12 — End-to-end tests, Lighthouse & polish

- **Playwright end-to-end tests** (`e2e/`) run against the production build:
  - search, the language switch and the not-found page
  - the performance calculator, a shared link, and *Copy link* round-trips
  - an aircraft on final opening the landing calculator for its type
  - no horizontal overflow on a phone
  - Weather and traffic APIs are mocked in the browser (`e2e/fixtures.ts`), so the tests don't depend on live data. One fixture is an A321 placed on a 4 NM final to 24L at Sabiha Gökçen; the test checks that it is detected as an arrival on 24L.
- **Lighthouse CI** (`lighthouserc.cjs`) audits the home page and an airport page on every push (desktop preset, 3 runs). The build fails if accessibility or SEO drops below 95.
- **Demo GIF:** `scripts/demo-gif.mjs` drives the live site with Playwright, captures frames and encodes them with `gifenc`, so it can be recorded again after any UI change.
- **Case study:** [`docs/case-study.md`](docs/case-study.md).

> **Findings & fixes:**
> - **The LCP was the map's attribution.** Lighthouse measured a 6.7 s Largest Contentful Paint on a throttled phone. The largest element turned out to be MapLibre's attribution text, painted late after the map loaded. It is now rendered with the page, below the map: **LCP 0.8 s**, mobile performance 49 → 72.
> - **Contrast:** secondary text was raised from `slate-500` to `slate-400` to pass WCAG AA, and the runway role selects got labels. Accessibility is now 100.
> - **Shared links:** panels further up load later and pushed a shared panel down, so the page now keeps it in place until the layout settles or the user scrolls. The mass slider now starts at a round value, so a shared 60,000 kg no longer shows as 60,013 kg.
>
> **Lighthouse now:**
>
> | Page | Device | Performance | Accessibility | Best practices | SEO |
> | --- | --- | --- | --- | --- | --- |
> | Home | Desktop | 100 | 100 | 100 | 100 |
> | Home | Phone (throttled) | 99 | 100 | 100 | 100 |
> | Airport | Desktop | 85–90 | 100 | 100 | 100 |
> | Airport | Phone (throttled) | ~72 | 100 | 100 | 100 |
>
> The rest of the airport page's cost is drawing the WebGL map on a throttled CPU. (Step 13 replaces the map with a light preview on phones.)

### Step 13 — Wind history, runway closures & a light map on phones

- **Wind history** (`src/lib/history.ts`, `src/components/HistoryPanel.tsx`):
  - `/api/metar/[icao]/history` returns the last 24 hours of METARs (cached for 10 minutes).
  - The runway choice with tower-style hysteresis was moved out of the TAF forecast into a shared `chooseRunway`, so the history and the forecast use exactly the same rules.
  - `runwayHistory` turns the observations into direction segments and changes; `windRose` bins the winds into 16 sectors and 3 speed bands. Both are unit-tested.
- **Runway closures** (`planWithClosures` in `src/lib/capacity.ts`):
  - Removes the closed runways. Ends already in use that are still open are kept; otherwise the best open runway for the wind takes over.
  - It reports the new headwind and crosswind, and whether anything is within limits.
  - The panel runs the same traffic on all runways for comparison.
  - Closures are stored in the share link (`closed=09L/27R`).
- **Light map on phones** (`src/components/MapPreview.tsx`):
  - On screens narrower than 768 px, an SVG preview replaces MapLibre until it is requested.
  - The screen class is read with `useSyncExternalStore`. While hydrating it is "unknown", so the map code isn't even downloaded on phones.
- **Tests:** 10 more unit tests, and 3 more end-to-end tests (history, closure and share link, phone preview).

> **Findings & fixes:**
> - **Flaky end-to-end tests.** Run many times in parallel, a few tests occasionally failed:
>   - **Typing before hydration:** a test sometimes changed a select before React had hydrated the page, and hydration reset it. Tests now wait until a client-only panel has loaded.
>   - **Shared clipboard:** parallel browsers on Windows share the system clipboard. The copied link is now captured inside the page.
>   - The suite has since passed 144 runs in a row.
> - **A closure can raise capacity.** At Istanbul with a south-westerly wind, the wind-based choice is the single runway 27. Closing it moves traffic to five parallel north–south runways, and capacity goes *up*. That is correct for the model, so the impact box turns green and explains why, instead of showing an improvement in red.
> - **Contrast** on the highlighted runway-table row was raised to keep accessibility at 100.
>
> **Phone, throttled:** the main-thread blocking time on the airport page fell from about 2.2 s to 0.7–0.85 s. The performance score is 70–83 depending on the airport. The largest element is now the weather card, so the score also depends on how fast the live METAR arrives.

### Step 14 — Capacity forecast, go-arounds & airport comparison

- **Hourly capacity forecast** (`src/lib/capacityForecast.ts`): every TAF hour's runways and headwind go through `saturationCapacity`. Hours with the same runways and a similar headwind (rounded to 5 kt) share one simulation, so a 30-hour forecast needs only a handful. A runway-change hour loses 15 minutes. The chart sits under the runway forecast strip.
- **Go-around detection** (`src/lib/goaround.ts`): the traffic hook keeps the last 10 minutes of samples per aircraft (status, height above the airport, vertical rate). A go-around is an arrival seen within 4 NM and below 1,500 ft that, within 6 minutes, climbs at 500 ft/min or more and gains at least 300 ft over its lowest point, with no on-ground sample in between (that would be a landing). Each aircraft is listed once per approach.
- **Airport comparison** (`/compare`, `src/lib/compare.ts`, `src/components/CompareView.tsx`): the query string is read inside a Suspense boundary, so the page shell is still prerendered. Each side fetches its own METAR; the capacity uses the same wind-based runway choice and simulation as the dashboard.
- **Tests:** 14 more unit tests (capacity forecast, go-around rules, comparison) and 3 more end-to-end tests (comparison page with swap and search, dashboard link, comparison on a phone).
- **Demo GIF** recorded again with the new panels.

> **Findings & fixes:**
> - **Desktop Lighthouse on the airport page dropped from about 85–90 to about 80.** Profiling showed the new panels cost only a few milliseconds. The long tasks come from MapLibre redrawing the aircraft layer every second, which is slow in Lighthouse's software-rendered WebGL. The aircraft animation now pauses while the map is off screen or the tab is hidden. That saves real work for users who scroll down, but it didn't fix the score (see Step 15).
> - **Go-arounds with 15-second updates.** The moment of the go-around is usually between two samples, so the rule looks at the whole recent track instead of a single climb reading.

### Step 15 — A faster desktop dashboard & a 24-hour comparison

- **Measuring first:** blocking only the MapLibre chunk in Lighthouse cut the airport page's total blocking time from about 2.4 s to 0.6 s. So the cost was starting the map itself (about 2 s of script plus the first WebGL frames), not the once-a-second redraws. Throttling the redraws alone would not have helped.
- **The map as a facade:** on desktop the dashboard now starts with the same light SVG preview as phones. MapLibre loads on the first sign of a user: a mouse move, scroll, key press or touch. Lighthouse suggests this pattern for heavy embeds. A visitor gets the full map almost at once, while a page that is only loaded (a crawler, an audit, a background tab) doesn't pay for it. The screenshot script sends a mouse move so README images still show the real map.
- **Layout shift:** with the blocking time gone, CI showed the next problem: a layout shift of 0.32. The weather card grew when the METAR arrived (slower on CI runners than locally) and pushed the runway diagram and the footer down. The loading state now keeps roughly the loaded card's height; with the METAR delayed by 8 s, the shift is 0.005.
- **Result:** desktop performance on the airport page went from about 63 to 98–99 locally (total blocking time ~2.4 s → under 70 ms). Lighthouse CI on GitHub: 100 (representative run; layout shift 0.005).
- **Comparison over 24 hours** (`alignForecasts` in `src/lib/compare.ts`): each airport's TAF goes through the runway forecast and the hourly capacity model, and the two series are lined up on the hours both TAFs cover.
- **Tests:** 3 more unit tests (aligning forecasts) and 1 more end-to-end test (the comparison chart with mocked TAFs).

### Step 16 — Delay outlook, phone scores, a public API & units

- **Delay outlook** (`delayOutlook` in `src/lib/capacityForecast.ts`): the live demand (arrivals from aircraft that could land in the next 10 minutes, departures seen over the last 10) goes through `averageDelay` with each forecast hour's runways and headwind. Hours with the same runways and headwind share one simulation, so a full TAF costs 3–5 ms. Until 10 minutes of departures have been watched, departures are taken as equal to arrivals, and the panel says so.
- **Phone Lighthouse, measured again:** the airport page now scores 95–100 with Lighthouse's default mobile settings (simulated slow 4G, 4× CPU slowdown). With the stricter devtools throttling it scores 83–93, against 70–83 before (accessibility, best practices and SEO stay at 100). On phones the comparison page had a layout shift of up to 0.14. Its table columns changed width as values arrived and its loading lines disappeared, so the columns are now fixed and the loading space is reserved.
- **Public API** (`src/lib/report.ts`, `src/app/api/v1/runway/[icao]/route.ts`, `/developers`):
  - The report is built by a pure function from the same modules as the dashboard, so it is unit-tested without a server.
  - The METAR and TAF are fetched together. If either fails, the report still comes back, with the failure listed in `unavailable`.
  - Responses carry open CORS and `s-maxage=300` headers.
  - The version is in the path, so fields can be added without breaking callers.
- **Units** (`src/lib/units.ts`, `UnitsSwitcher`): a cookie-backed preference in the same context as the language. All calculations stay in feet and knots; only the display changes.
- **Tests:** 11 more unit tests (delay outlook, report, units) and 3 more end-to-end tests (delay outlook, API docs and errors, units switch with reload).

> **Finding:** at first, reading the units cookie after hydration always stored a new object, so every panel rendered once more while the page was still hydrating. For a moment, end-to-end tests then saw two copies of the shared panels, and their strict selectors failed. The provider now keeps the previous object when nothing changed. The suite passed 3 full runs in a row afterwards.

### Step 17 — Arrival sequence, embeddable card, OpenAPI, alerts & a smarter search

- **Arrival sequence** (`src/lib/sequence.ts`, `ArrivalSequence`):
  - The same inbound ETA as the demand estimate orders the arrivals.
  - Each aircraft's type designator gives its wake category: a short list of heavies and supers, light types by prefix, and Medium for the rest.
  - The gap to the aircraft ahead is compared with `max(3 NM, ICAO wake minimum)` at the follower's speed, capped at 160 kt for final approach.
- **Embeddable card** (`src/lib/embed.ts`, `/embed/[icao]`):
  - A route handler returns a self-contained HTML card built from the public report, with no React and no JavaScript.
  - It reloads itself every 5 minutes and sends `frame-ancestors *` so any site can frame it.
  - The `/developers` page shows it live in both themes.
- **OpenAPI 3.1** (`src/lib/openapi.ts`, `/api/v1/openapi.json`):
  - The schema is written once in TypeScript.
  - A unit test validates real reports against it, with `additionalProperties: false`. A field added to the report without being documented fails the test.
  - Before release, live reports for six airports were also checked against it.
- **Runway change alerts** (`src/lib/alerts.ts`, `RunwayAlerts`):
  - Every minute, the browser checks whether a forecast change is within 30 minutes, and also watches the recommended runway.
  - Sent alerts are remembered in `sessionStorage`, so a reload doesn't repeat them. The on/off choice is kept per airport in `localStorage`.
  - The end-to-end test fixes the page clock 15 minutes before a TAF change and records notifications with a stand-in `Notification`.
- **Search** (`src/lib/cityAliases.ts`):
  - Searching already covered IATA codes and cities. The gap was other names: `Londra`, `Kahire`, `NYC` and `Germany` all returned nothing.
  - Turkish exonyms, older spellings and metro codes now map to the city in the data.
  - Country names come from `Intl.DisplayNames` in English and Turkish, so no country list has to be maintained. A country search lists its large airports, those with more and longer runways first.
- **Tests:** 17 more unit tests (sequence, embed, OpenAPI, alerts, search) and 2 more end-to-end tests (wake spacing in the sequence, alerts with a fixed clock). The API test now also covers the embed and OpenAPI endpoints.

> **Finding (sequence):** the first version of the sequence looked 30 minutes ahead, but traffic is only fetched within 25 NM: about 7 minutes at approach speeds, plus vectoring. Dubai showed just three arrivals "in the next 30 minutes". The window is now 15 minutes, and the panel says the radius limits what it can see.


### Step 18 — A demo mode with a recorded busy hour

- **Why:** live traffic is the heart of the dashboard, but it depends on the hour. Late at night even Heathrow is nearly empty, and the traffic, sequence, delay and go-around panels look bare.
- **Recording** (`scripts/record-demo.mjs`): ten minutes of Heathrow on a December evening, one ADS-B frame every 15 seconds with about 50 aircraft each, plus the METAR and TAF of that moment. Coordinates are rounded to 5 decimals to keep the file small.
- **Replay** (`src/lib/demo.ts`, `/api/demo/[icao]/[kind]`):
  - The demo endpoints return the same shapes as the live ones, so the dashboard only swaps the URL; no model changes.
  - Frames follow the wall clock and loop. Aircraft ids carry the loop number, so the jump back to the start isn't read as a go-around or a doubled track.
  - The TAF is moved forward by whole hours, so the forecast starts now and its hours stay on the hour. The METAR stays as recorded, so its time matches its raw text and the date in the banner.
- **Way in:** `?demo=1`, a link on the home page and on Heathrow's dashboard, and a hint on any airport with fewer than 10 aircraft in range. A banner marks the demo, and one link returns to live data.
- **Screenshots and GIF:** the traffic screenshots and the demo GIF now use the recording, so they look the same whenever they are retaken.
- **Tests:** 4 unit tests (frame stepping and looping, weather shift) and 2 end-to-end tests (the demo from the home page and back, the hint at a quiet airport).

---

## How it works

### Wind components

For a runway with true heading *H* and wind from direction *D* at speed *V*, with θ = D − H:

| Component | Formula |
| --- | --- |
| Headwind (negative = tailwind) | V·cos θ |
| Crosswind (positive = from the right) | V·sin θ |

### Runway-use detection

Each aircraft's estimated current position is projected into every runway end's frame:

- **along:** the distance along the extended centreline from the threshold
- **cross:** the sideways offset from it

| Status | Rule |
| --- | --- |
| **Arrival** | before the threshold (≤ 12 NM); track within 20° of the runway heading; lateral offset ≤ 0.4 NM + 6% of the distance; below a generous 3° glide-path envelope; not climbing |
| **Departure** | past the far end (≤ 10 NM); aligned; climbing |
| **Rolling** | on the runway surface; ≥ 40 kt; aligned within 15° |

When several runway ends match, the one with the **smallest lateral offset** wins. This separates close parallels such as 16L/16R. The ends in use are then compared with the recommendation:

- **match:** every runway end in use is a recommended one
- **partial:** some of them are
- **mismatch:** none of them are

### Performance model

A pure physics model is only as good as its inputs. Published brochure figures, on the other hand, exist for just one condition. The calculator combines the two:

1. **Atmosphere:**
   - pressure altitude = elevation + (1013.25 − QNH) × 27 ft
   - air density ρ comes from that pressure and the outside air temperature
   - σ = ρ/ρ₀, and density altitude is shown as well
2. **Take-off (all engines):**
   - lift-off speed: VLOF = 1.15·VS, where VS = √(2W / ρ·S·CLmax)
   - mean acceleration at 0.7·VLOF from:
     - thrust T₀·σ^0.75 (lapsing with speed)
     - aerodynamic drag
     - rolling friction μ (by runway condition)
     - slope
   - ground roll = (VLOF − wind)² / 2a
   - plus the airborne segment to 35 ft
   - +15%
3. **Landing:**
   - VREF = 1.3·VS
   - 3° approach from 50 ft, plus the flare
   - braking deceleration by condition (dry 3.0, wet 2.0, snow 1.3, ice 0.7 m/s²)
   - required distance = dry distance ÷ 0.6; wet or contaminated = the larger of that +15% and the actual contaminated distance +15%
4. **Wind** is counted as 50% of a headwind and 150% of a tailwind, as in certification practice.
5. **Calibration:** for each type, factor = published reference field length ÷ model result at the reference condition. The references are:
   - take-off: MTOW, ISA, sea level
   - landing: MLW, dry, sea level

   The physics therefore only has to get the *changes* with conditions right, not the absolute numbers.
6. **Max take-off mass:** a binary search between empty weight and MTOW.

It does **not** model engine failure (V1, accelerate-stop), obstacle clearance, flap options or engine flat-rating. For real-world use, always use certified performance data.

### Runway forecast

For each hour of the TAF:

1. **Prevailing wind:** the base group, every FM group that has started, and every BECMG group whose change is complete. A BECMG still in progress marks the hour as *changing*.
2. **Analysis:** that wind goes through the same runway analysis as the METAR.
3. **Keeping the runway in use:** the runway already in use is kept, as long as it is within limits and one of these holds:
   - the wind is calm or variable, or
   - its tailwind is ≤ 5 kt, its crosswind ≤ 20 kt, and no other direction offers more than 8 kt extra headwind.
4. **Changes:** a change is only reported when the new runway is not one of the ends already in use, so a switch between parallels doesn't count.
5. **Temporary winds:** the strongest TEMPO/PROB wind valid that hour is checked separately and flagged when it would push the runway out of limits.

### Capacity simulation

Flights are generated as a random (Poisson) stream at the requested rates and served first-come first-served on each queue. Each runway remembers its last arrival and last departure.

| Rule | Value |
| --- | --- |
| Arrival spacing | ICAO wake minima on final (e.g. Heavy → Medium 5 NM, Super → Medium 7 NM), at least the radar minimum (3 / 2.5 NM), converted to time at the follower's ground speed (approach speed − headwind) |
| Departure spacing | ICAO wake time minima (2 min behind a Heavy, 3 min behind a Super), otherwise 75 s |
| Runway occupancy | arrivals 45–60 s, departures 35–55 s, by wake category |
| Mixed mode | a departure rolls only after the arrival has vacated, and while the next arrival is still at least 2 NM out |
| Priority | arrivals first, but when departures have waited 5 minutes longer than arrivals, a gap is opened for them |
| Parallel runways | closer than 760 m: operated as one runway; further apart: independent |

From these rules the simulation derives:

- **Capacity:** throughput under constant over-demand
- **Practical capacity:** the demand at which the average delay reaches 4 minutes (the FAA's traditional definition)
- **The delay curve:** each point averages four random runs

---

## Tech stack & architecture

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components, Partial Prerendering) |
| Language | TypeScript |
| UI | React 19, Tailwind CSS 4 |
| Map | MapLibre GL + OpenFreeMap vector tiles (no API key) |
| Tests | Vitest (unit), Playwright (end-to-end), Lighthouse CI |
| CI / hosting | GitHub Actions, Vercel |

```
scripts/
  build-airports.ts         OurAirports CSV → compact JSON (src/data/airports.json)
  screenshots.mjs           README screenshots via the Chrome DevTools Protocol
  demo-gif.mjs              README demo GIF (Playwright + gifenc)
e2e/                        Playwright end-to-end tests with mocked APIs
src/lib/
  wind.ts                   wind components, runway ranking, parallel-runway grouping
  airports.ts               in-memory airport index + search (server-only)
  weather.ts                METAR (5 min) and TAF (30 min) fetch with `use cache`
  taf.ts                    TAF normalisation, shared runway choice (chooseRunway), hour-by-hour forecast
  history.ts                24-hour runway-direction history and wind rose
  adsb.ts                   ADS-B providers (adsb.lol → OpenSky), cached 15 s
  traffic.ts                approach / departure / roll classification, dead reckoning
  aircraft.ts               aircraft type data (masses, wing area, thrust, reference lengths)
  performance.ts            atmosphere, take-off & landing model, calibration, max mass
  capacity.ts               runway capacity & delay simulation (event-driven, ICAO wake separation)
  capacityForecast.ts       hour-by-hour capacity from the TAF runway forecast
  goaround.ts               go-around detection from successive ADS-B samples
  compare.ts                side-by-side airport summary (runway use and capacity in the current wind)
  geo.ts                    local planar projection for runway geometry
  scenario.ts               shareable scenario links (query string ↔ panel inputs)
  report.ts                 the public API's JSON report (same modules as the dashboard)
  units.ts                  display units (m/ft, kt/km/h) and their formatting
  sequence.ts               arrival sequence and wake categories from ADS-B
  embed.ts                  the embeddable runway card (plain HTML)
  openapi.ts                OpenAPI 3.1 description of the public API
  alerts.ts                 runway-change alert timing and preference
  cityAliases.ts            other city names, metro codes and country aliases for search
  demo.ts                   demo mode: replaying a recorded busy hour (frames, shifted METAR/TAF)
  og/card.tsx               shared parts of the social preview images
src/components/             dashboard, map, diagram, traffic, runway table, performance & capacity panels, SVG charts
src/app/
  page.tsx                  home (search + featured airports, static)
  airport/[icao]/page.tsx   dashboard (12 popular airports prerendered, others on demand)
  compare/page.tsx          airport comparison (?a=LTFM&b=EGLL)
  developers/page.tsx       public API documentation
  opengraph-image.tsx       social preview images (home and airport/[icao])
  api/airports              search endpoint
  api/metar/[icao]          cached METAR proxy
  api/taf/[icao]            cached TAF proxy
  api/metar/[icao]/history  cached 24-hour METAR history
  api/traffic/[icao]        cached ADS-B proxy
  api/v1/runway/[icao]      public JSON API (CORS open, cached 5 min)
src/i18n/                   typed EN/TR dictionaries + client provider
```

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
| `npm run test:e2e` | Run the Playwright end-to-end tests (after `npm run build`; first run `npx playwright install chromium`) |
| `npm run lighthouse` | Run Lighthouse CI against the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm run data:build` | Re-download and rebuild the airport/runway data set |
| `npm run screenshots` | Re-capture the README screenshots (needs Chrome or Edge); pass a URL to use a local server |
| `node scripts/demo-gif.mjs` | Re-record the demo GIF from the live site |

## Roadmap

- [x] Airport search, map and runway diagram
- [x] Live METAR and active runway recommendation
- [x] English / Turkish interface
- [x] Deployment (Vercel), CI (GitHub Actions) and screenshots
- [x] Live aircraft (ADS-B) and observed runway-use detection
- [x] Take-off / landing distance calculator
- [x] Runway capacity and delay simulation
- [x] Runway forecast from the TAF
- [x] Link the modules: aircraft on the map → its performance, live demand → capacity
- [x] Shareable scenario links and social preview images
- [x] End-to-end tests (Playwright), Lighthouse CI, demo GIF and case study
- [x] 24-hour wind history and wind rose
- [x] Runway closure scenario in the capacity simulation
- [x] Light map preview on phones
- [x] Hourly capacity forecast from the TAF
- [x] Go-around detection from ADS-B
- [x] Airport comparison
- [x] Delay outlook from live demand and the TAF
- [x] Public JSON API
- [x] Metres / feet and knots / km/h
- [x] Arrival sequence with wake spacing
- [x] Embeddable runway card and OpenAPI description
- [x] Runway change alerts
- [x] Search by Turkish city names, metro codes and countries
- [x] Demo mode with a recorded busy hour
- [ ] Runway closures from real NOTAMs
- [ ] Track how often the recommended runway matches the runway actually used

## Data sources

- Airports and runways: [OurAirports](https://ourairports.com/data/) (public domain)
- Weather: [aviationweather.gov](https://aviationweather.gov/data/api/) METAR and TAF APIs
- Live aircraft: [adsb.lol](https://adsb.lol/) (ODbL) and [OpenSky Network](https://opensky-network.org/)
- Map tiles: [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles, © OpenStreetMap contributors
- Aircraft figures: approximate public manufacturer data. They are used only for calibration, not certified data.

---

## Türkçe özet

**Runway Ops**, dünya genelinde ~4.400 havalimanı için çalışan bir havalimanı operasyon panelidir. Arayüz Türkçe ve İngilizce kullanılabilir.

📄 Projenin hikâyesi, zorlukları ve sonuçları: [vaka çalışması (Türkçe)](docs/case-study.tr.md).

**Neler yapar:**

1. **Rüzgar ve aktif pist:** Son METAR'dan her pist ucu için karşı, kuyruk ve yan rüzgar bileşenlerini hesaplar ve en uygun pisti önerir.
2. **Pist tahmini:** Resmî meydan tahminini (TAF) saat saat pist yönüne çevirir ve pist değişikliğinin ne zaman bekleneceğini gösterir.
3. **Canlı trafik:** ADS-B verisindeki uçakları haritada gösterir ve her birini yaklaşma, kalkış veya pistte olarak sınıflandırır. Böylece gerçekte kullanılan pistleri rüzgar önerisiyle karşılaştırır. Sayfa açıkken pas geçmeleri (go-around) de tespit eder.
4. **Kalkış ve iniş performansı:** Seçilen uçak tipi, ağırlık, pist durumu ve hava koşullarında gereken ve mevcut mesafeyi karşılaştırır. V-hızlarını, yoğunluk irtifasını ve azami kalkış ağırlığını verir.
5. **Kapasite ve gecikme simülasyonu:** ICAO iz türbülansı ayrımlarıyla çalışan olay tabanlı bir kuyruk modelidir. Kullanılan pistlerin saatte kaç hareket kaldırabildiğini ve talep arttıkça gecikmenin nasıl büyüdüğünü gösterir. Grafikler: bekleyen uçaklar, talebe göre gecikme eğrisi ve pist zaman çizelgesi. TAF'tan saat saat kapasite tahmini de çıkarır.
6. **Havalimanı karşılaştırma:** İki havalimanının pistlerini, rüzgara göre kullanılan pistini ve bu rüzgardaki kapasitesini yan yana gösterir.
7. **Gecikme görünümü:** Canlı trafikten ölçülen talebi her tahmin saatinin pistleriyle kuyruk simülasyonundan geçirir ve saat saat ortalama gecikmeyi gösterir.
8. **Herkese açık API:** `/api/v1/runway/{icao}` adresinden aynı bilgileri JSON olarak verir; anahtar gerekmez ([dokümantasyon](https://runway-ops-nu.vercel.app/developers)). OpenAPI 3.1 tanımı `/api/v1/openapi.json` adresindedir. `/embed/{icao}` ise başka sitelere iframe ile eklenebilen küçük bir pist kartı verir.
9. **Varış sırası:** Gelen uçakları tahmini iniş sırasına koyar. Her uçağın iz türbülansı kategorisini ve öndekiyle arasındaki süreyi gösterir. Gerekli aralıktan yakın olan çiftleri işaretler.
10. **Pist değişikliği bildirimi:** Sayfa açıkken, tahmindeki bir pist değişikliğinden 30 dakika önce ve rüzgar kullanılan pisti değiştirdiğinde tarayıcı bildirimi gönderir.
11. **Demo modu:** Gece gibi sakin saatlerde trafik panelleri boş kalabilir. [`/airport/EGLL?demo=1`](https://runway-ops-nu.vercel.app/airport/EGLL?demo=1) adresi, Heathrow'da kaydedilmiş yoğun bir akşamın 10 dakikasını METAR ve TAF'ıyla birlikte döngü hâlinde oynatır. Bağlantısı ana sayfada ve trafiği az olan havalimanlarında da var.

**Siteyi kullanma:**

1. Arama kutusuna ICAO/IATA kodu, havalimanı, şehir ya da ülke adı yazın. `Londra`, `Münih`, `NYC` ve `Almanya` gibi aramalar da çalışır.
2. Harita, hava durumu ve pist diyagramına bakın.
3. Canlı trafik panelinde hangi pistlerin kullanıldığını görün.
4. Pist analizinde rüzgar bileşenlerini inceleyin. **Son 24 saat** panelinde rüzgarın gün içindeki seyrini, rüzgar gülünü ve pist yönü değişikliklerini görün. Pist tahmini panelinde önümüzdeki saatlerde pist değişikliği beklenip beklenmediğini ve saatlik kapasitenin nasıl değişeceğini görün.
5. Performans panelinde uçak tipini, ağırlığı, pisti ve pist durumunu seçip sonucu görün. Hava girdileri METAR'dan otomatik dolar; "ya şöyle olsaydı" senaryoları için değiştirebilirsiniz.
6. Haritada veya trafik tablosunda bir uçağın **Performans →** düğmesine basın; hesaplayıcı o uçağın tipi ve kullandığı pistle açılır. Kapasite panelinde **Canlı talebi kullan** ile simülasyonu o anki trafikle çalıştırın. Talebi, filo karışımını ve pist rollerini (karışık / yalnız iniş / yalnız kalkış) değiştirip gecikmenin nasıl değiştiğini izleyin. **Pist kapat** bölümünde bir piste tıklayarak bakım senaryosunu deneyin; panel kapasite ve gecikmedeki değişimi gösterir.
7. Performans veya kapasite panelindeki **Bağlantıyı kopyala** düğmesiyle senaryoyu paylaşın. Bağlantıyı açan kişi aynı değerleri ve aynı sonucu görür. Sayfalar sosyal medyada paylaşıldığında havalimanının pist çizimiyle bir önizleme kartı görünür.
8. Sağ üstteki **EN / TR** düğmesiyle dili, yanındaki menüyle birimleri (m / ft, kt / km/sa) değiştirin.
9. Panelin üstündeki **⇄ Karşılaştır** ile iki havalimanını yan yana karşılaştırın (ör. `/compare?a=LTFM&b=EGLL`). Tablonun altındaki grafik, iki havalimanının önümüzdeki 24 saatteki kapasitesini TAF'a göre gösterir.

**Geliştirme sırası:**

1. Veri seti
2. Rüzgar hesabı
3. Panel, harita ve diyagram
4. İki dilli arayüz
5. Yayın, CI ve ekran görüntüleri
6. Canlı ADS-B
7. Performans hesaplayıcı
8. Kapasite ve gecikme simülasyonu
9. TAF ile pist tahmini
10. Modüllerin birbirine bağlanması
11. Paylaşılabilir senaryo bağlantıları ve önizleme görselleri
12. Uçtan uca testler (Playwright), Lighthouse CI, demo GIF ve vaka çalışması
13. Rüzgar geçmişi, pist kapatma senaryosu ve telefonda hafif harita
14. Saatlik kapasite tahmini, pas geçme tespiti ve havalimanı karşılaştırma
15. Masaüstünde haritanın ilk etkileşimde yüklenmesi (Lighthouse ~63 → 98–99) ve karşılaştırmaya 24 saatlik kapasite grafiği
16. Gecikme görünümü, telefon Lighthouse ölçümü, herkese açık API ve birim seçimi
17. Varış sırası, gömülebilir pist kartı, OpenAPI tanımı, pist değişikliği bildirimi ve Türkçe şehir ve ülke adlarıyla arama
18. Kayıtlı yoğun saatle demo modu, yeni ekran görüntüleri ve demo GIF'i, vaka çalışmasına sonuç bölümü

Her adımın ayrıntısı ve karşılaşılan sorunlar yukarıdaki [How it was built](#how-it-was-built-step-by-step) bölümündedir.

> ⚠️ Yalnızca eğitim amaçlıdır; operasyonel veya uçuş planlaması amaçlı kullanılamaz.

## License

Code is released under the [MIT License](LICENSE). Third-party data and libraries remain under their own licenses.
