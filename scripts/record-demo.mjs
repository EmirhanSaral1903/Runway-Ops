// Record a few minutes of live traffic, plus the METAR and TAF, for the demo
// mode (`?demo=1`). Run against a dev server at a busy hour:
//   node scripts/record-demo.mjs EGLL 10   → public/demo/EGLL.json
import fs from "node:fs";

const icao = (process.argv[2] ?? "EGLL").toUpperCase();
const minutes = Number(process.argv[3] ?? 10);
const base = process.env.BASE_URL ?? "http://localhost:3000";
const STEP_S = 15;

const get = async (path) => {
  const res = await fetch(base + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

const round = (v, d) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

const recordedAt = Date.now();
const { metar } = await get(`/api/metar/${icao}`);
const { taf } = await get(`/api/taf/${icao}`);
const frames = [];
const total = Math.round((minutes * 60) / STEP_S);

for (let i = 0; i < total; i++) {
  const started = Date.now();
  try {
    const snap = await get(`/api/traffic/${icao}`);
    frames.push({
      t: Math.round((Date.parse(snap.fetchedAt) - recordedAt) / 1000),
      aircraft: snap.aircraft.map((a) => ({
        ...a,
        lat: round(a.lat, 5),
        lon: round(a.lon, 5),
        trackDeg: round(a.trackDeg, 0),
        groundSpeedKt: round(a.groundSpeedKt, 0),
        ageSec: round(a.ageSec, 0),
      })),
    });
    console.log(`frame ${i + 1}/${total}: ${snap.aircraft.length} aircraft`);
  } catch (e) {
    console.log(`frame ${i + 1}/${total}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, Math.max(0, STEP_S * 1000 - (Date.now() - started))));
}

fs.mkdirSync("public/demo", { recursive: true });
const out = { icao, recordedAt: new Date(recordedAt).toISOString(), stepS: STEP_S, metar, taf, frames };
fs.writeFileSync(`public/demo/${icao}.json`, JSON.stringify(out));
console.log(`saved public/demo/${icao}.json (${frames.length} frames)`);
