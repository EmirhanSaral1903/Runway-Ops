# Case study: Runway Ops

*An airport runway operations dashboard, built as a portfolio project.*
[Live site](https://runway-ops-nu.vercel.app/) · [Source](https://github.com/EmirhanSaral1903/Runway-Ops) · [Türkçe](case-study.tr.md)

![Demo: search, dashboard, live traffic, performance calculator, capacity forecast, wind history, runway closure, sharing and airport comparison](demo.gif)

---

## The problem

At any airport, a few questions come up again and again:

- **Which runway is in use, and why?**
- **When will it change?**
- **Can this aircraft take off or land here today?**
- **How many movements can the runways handle before delays build up?**

Most public tools answer one of these at a time: a METAR decoder, a flight tracker, a spreadsheet. Runway Ops answers all four for any of ~4,400 airports. It combines live weather, the forecast, live ADS-B traffic and two models (aircraft performance and runway capacity) in one page.

The aim was not just to display data. It was to **turn raw aviation data into operational answers** and to show how they are worked out.

## What I built

| Module | Question it answers | Approach |
| --- | --- | --- |
| Wind & active runway | Which runway should be in use? | METAR → head/tail/crosswind per runway end, limit checks, parallel-runway grouping |
| Runway forecast | When will it change? | TAF → hourly prevailing wind → same analysis, with tower-style hysteresis |
| Live traffic | Which runway is *actually* in use? | ADS-B aircraft classified as arriving / departing / rolling against every runway; go-arounds detected from the recent track |
| Performance | Does this aircraft fit this runway? | Physics model (density, thrust, drag, friction, slope), calibrated per type |
| Capacity | How many movements per hour, and what delay? | Discrete-event queue simulation with ICAO wake-turbulence separation; hour by hour from the TAF |
| Comparison | How do two airports compare right now? | The same runway choice and capacity model, side by side |
| Delay outlook | Where will the runways cause delays? | Live demand through each forecast hour's runways in the queue simulation |
| Public API | Can other tools use this? | `/api/v1/runway/{icao}`: the same analysis as JSON |

The modules feed each other:

- Click an aircraft on the map, and the performance calculator opens for its type, set to landing or take-off on the runway it is using.
- Live traffic gives the capacity simulation its demand.
- Any scenario can be shared as a link.

## Approach

### 1. Start from the data, and check it

The runway data comes from OurAirports (6,404 runways). Before using it, I compared the published runway headings with the threshold coordinates. About **2% were missing or more than 5° off**; Istanbul's runways were listed as 174° instead of 179°. Headings are therefore computed from the coordinates, and a test guards this. Lesson learned early: **public data has to be checked before it is trusted.**

### 2. Model the domain, not just the UI

Each model is a pure TypeScript module with unit tests, kept separate from React:

- **Performance (`performance.ts`):** a first-principles take-off and landing model. On its own it isn't accurate, so for each aircraft type a factor scales it to that type's published field lengths. Conditions then move the result in the right direction and by plausible amounts: hot & high, tailwind, slope, wet or icy runways.
- **Capacity (`capacity.ts`):** an event-driven simulation. Arrivals are spaced by wake category in nautical miles, converted to time at the approach ground speed. Departures are spaced by time. On a mixed-mode runway, a departure can only roll after the arrival has vacated and while the next arrival is at least 2 NM out. Results were checked against known orders of magnitude (≈ 43 arrivals/h on a single runway, ≈ 66 movements/h in mixed mode).
- **Forecast (`taf.ts`):** simply re-running the runway choice for each forecast hour made the runway flip on every small wind shift. Real towers don't work that way. I added **hysteresis**: the runway in use is kept while its tailwind, crosswind and headwind deficit stay within set limits. With it, Denver's TAF gives two sensible changes instead of three.

### 3. Validate against the real world

- **Live traffic vs. the model:** at Istanbul, the arrivals and departures detected from ADS-B matched the wind-based recommendation.
- **Stale positions:** the traffic panel showed an arrival at 1.9 NM while the map showed it much closer. The cause was position reports 37–57 s old. Each aircraft is now dead-reckoned to "now" before it is classified.

### 4. Engineer it like a product

- **Rendering:** Next.js 16 App Router with Cache Components. Popular airports are prerendered, and weather is cached on the server (`"use cache"`).
- **Shared links without losing prerendering:** reading the query string with `useSearchParams` would have made the whole dashboard client-rendered. Instead it is read after hydration with `useSyncExternalStore`, and only the two affected panels are remounted.
- **Testing:**
  - 144 unit tests cover the domain logic.
  - 23 Playwright end-to-end tests use mocked weather and traffic, so they are deterministic. They cover search, language, the calculator, shared links, copy link, aircraft → performance, wind history, runway closures, the airport comparison, the arrival sequence, runway change alerts, the public API, the demo mode and the phone layout.
- **Quality gates:** every push runs lint, typecheck, unit tests, build, end-to-end tests and **Lighthouse CI**.
- **Bilingual UI:** the Turkish dictionary is type-checked against the English one, so a missing translation is a compile error.

## Hard parts and what I learned

1. **Floating-point hydration mismatches.** SVG coordinates computed with `Math.cos` differed in the last bits between Node and the browser. Rounding to 0.01 px fixed it in the runway diagram and the charts.
2. **A simulation that was wrong in a plausible way.** The first capacity estimates looked believable but were too low. Every flight was "ready" at time 0, so departures never found a gap. **A model that runs without errors can still be wrong**, so I now check against reference values early.
3. **Unreliable upstream services.** The ADS-B providers sometimes time out from cloud servers, and my own ISP blocks one of them. The client therefore has a fallback provider, short failure caching and automatic retry; errors are returned, not thrown.
4. **Measure before optimising.** When the desktop score fell to about 80, the obvious suspect was the once-a-second aircraft redraw. Blocking the map chunk in Lighthouse showed the real cost was starting MapLibre at all (TBT 2.4 s → 0.6 s). Loading the map on the first user interaction brought the score to 98–99 locally and 100 on CI, once a layout shift in the weather card was fixed too.
5. **A surprising performance bottleneck.** Lighthouse reported a mobile LCP of 6.7 s on the airport page. The "largest contentful paint" turned out to be the **map's attribution text**, painted late after MapLibre loaded. Rendering the attribution with the page took LCP down to **0.8 s**, and the mobile performance score went from 49 to 72.
6. **Live data has quiet hours.** Everything on the traffic side depends on what is in the air at that moment. Late at night Heathrow has almost nothing, so the arrival sequence, delay outlook and go-arounds all look empty. A visitor who arrives then sees the weakest version of the project. Ten minutes of a busy evening at Heathrow, recorded with its METAR and TAF and replayed through the same endpoints, fixed that without touching the models. Aircraft ids are renewed on every loop, so the jump back to the start isn't mistaken for a go-around.

## Results

- **Coverage:** ~4,400 airports and 6,404 runways, with live data for every one.
- **Lighthouse (desktop, Lighthouse CI):**
  - home page: 100 / 100 / 100 / 100
  - airport dashboard: 98–99 performance locally (Lighthouse CI on GitHub: 100 (representative run; layout shift 0.005)); 100 accessibility, best practices and SEO. The map now starts as a light preview and loads MapLibre on the first mouse move, scroll or key press.
- **Phone (throttled):**
  - home page: 99 performance
  - airport dashboard: 95–100 with Lighthouse's default mobile settings, 83–93 with the stricter devtools throttling
- **Every push** is linted, type-checked, unit-tested, end-to-end tested, audited and deployed automatically.

## What I would do next

Since the first version of this case study, several of these have shipped:

- a 24-hour wind history with a wind rose
- a runway-closure scenario in the capacity model
- a light SVG map preview on phones (main-thread blocking 2.2 s → ~0.8 s)
- an hour-by-hour capacity forecast from the TAF
- go-around detection from ADS-B
- a side-by-side airport comparison, with a 24-hour capacity outlook
- a delay outlook from live demand
- a public JSON API and a choice of units
- an arrival sequence with wake-turbulence spacing
- an embeddable runway card and an OpenAPI description
- runway change alerts in the browser
- search by Turkish city names, metro codes and countries
- a demo mode that replays a recorded busy hour

Still to do, both needing a hosted database or an API key:

- **Measure the model against reality:** record, every few minutes, the runway the model recommends and the runway ADS-B shows in use, and publish how often they agree.
- **Runway closures from real NOTAMs** instead of the manual closure scenario.

## Conclusion

Runway Ops started as a question: which runway will an airport use, and why? The answer turned out to need most of an airport's operational picture: wind components, ADS-B traffic, aircraft performance, queueing under wake separation and the terminal forecast. Each piece is simplified, but they are connected, so one change of wind shows up everywhere it would in reality.

What I take from it:

- **Domain models need checking against the world, not only against tests.** The capacity model passed its tests while being wrong. Comparing runway use with real traffic found more problems than any unit test.
- **Small, pure functions pay off.** The API, the embeddable card, the comparison page and the delay outlook were each quick to add, because the logic already lived in tested functions without UI.
- **Performance work starts with a measurement.** Both large wins, the map facade and the LCP fix, came from questioning the obvious suspect.
- **Show the project at its best by design.** Live data is the point of the project but also its risk. The demo mode makes sure a visitor at any hour sees what it can do.

---

*Educational project. Not for operational, navigational or flight-planning use.*
