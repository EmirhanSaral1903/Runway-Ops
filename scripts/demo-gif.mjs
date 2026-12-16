/**
 * Records the README demo GIF (docs/demo.gif) by driving the live site with
 * Playwright: search → the recorded busy hour at Heathrow (demo mode) →
 * traffic and arrival sequence → aircraft → performance → forecast and
 * history → capacity and runway closure → share → airport comparison.
 *
 *   node scripts/demo-gif.mjs [baseUrl]
 *
 * Frames are captured as PNGs, scaled down and encoded with gifenc. Each frame
 * has its own delay, so the GIF reads like a storyboard rather than a video.
 */
import { chromium } from "@playwright/test";
import gifenc from "gifenc";
import pngjs from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;
const { PNG } = pngjs;
import fs from "node:fs";

const BASE = process.argv[2] ?? "https://runway-ops-nu.vercel.app";
const OUT = "docs/demo.gif";
const VIEW = { width: 1280, height: 800 };
const SCALE = 0.75;

const frames = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bilinear downscale of an RGBA buffer. */
function resize({ data, width, height }, scale) {
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, (y + 0.5) / scale - 0.5);
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, (x + 0.5) / scale - 0.5);
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      for (let c = 0; c < 4; c++) {
        const a = data[(y0 * width + x0) * 4 + c];
        const b = data[(y0 * width + x1) * 4 + c];
        const d = data[(y1 * width + x0) * 4 + c];
        const e = data[(y1 * width + x1) * 4 + c];
        out[(y * w + x) * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
      }
    }
  }
  return { data: out, width: w, height: h };
}

async function snap(page, delay) {
  const buf = await page.screenshot();
  if (process.env.FRAMES_DIR) fs.writeFileSync(`${process.env.FRAMES_DIR}/${String(frames.length).padStart(2, "0")}.png`, buf);
  const png = PNG.sync.read(buf);
  frames.push({ ...resize(png, SCALE), delay });
}

/** Scroll smoothly so that `selector` ends up near the top, capturing a few frames. */
async function scrollTo(page, selector, offset = 80) {
  const target = await page.evaluate(
    ([sel, off]) => document.querySelector(sel).getBoundingClientRect().top + window.scrollY - off,
    [selector, offset],
  );
  const start = await page.evaluate(() => window.scrollY);
  const steps = 5;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.evaluate((y) => window.scrollTo(0, y), start + (target - start) * ease);
    await sleep(60);
    await snap(page, 80);
  }
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEW, locale: "en-US", colorScheme: "dark" });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await context.newPage();

// 1. Home and search.
await page.goto(BASE);
await page.waitForLoadState("networkidle");
await snap(page, 1500);
const search = page.getByRole("main").getByRole("combobox");
await search.click();
// A Turkish city name finds London's airports.
for (const ch of "londra") {
  await search.press(ch);
  await sleep(90);
  await snap(page, 110);
}
await page.getByRole("option", { name: /EGLL/ }).waitFor();
await snap(page, 1300);

// 2. The recorded busy hour at Heathrow: map, traffic, weather, runway.
await search.press("Escape");
await page.getByTestId("home-demo").click();
await page.waitForURL(/airport\/EGLL\?demo=1/);
// The map loads on the first pointer movement once the page is hydrated.
await page.waitForTimeout(2000);
await page.mouse.move(400, 400);
await page.mouse.move(420, 420);
await page.waitForTimeout(7000);
for (let i = 0; i < 4; i++) {
  await snap(page, i === 3 ? 1800 : 600);
  await sleep(1000);
}

// 3. Traffic table and arrival sequence, then an aircraft → performance calculator.
await scrollTo(page, "[data-testid=traffic-panel]");
await snap(page, 1800);
await scrollTo(page, "[data-testid=arrival-sequence]");
await snap(page, 2200);
const perfButton = page.getByRole("button", { name: /^Performance/ }).first();
const panel = page.getByTestId("performance-panel");
if (await perfButton.count()) {
  await perfButton.click();
  await sleep(1200);
} else {
  await panel.scrollIntoViewIfNeeded();
  await panel.getByRole("tab", { name: "Landing" }).click();
}
await page.evaluate(() => {
  document.getElementById("performance").scrollIntoView();
  window.scrollBy(0, -80);
});
await sleep(300);
await snap(page, 2600);

// 4. What if the runway were covered in snow?
await panel.getByLabel("Runway condition").selectOption("snow");
await sleep(300);
await snap(page, 2200);

// 4b. Runway forecast with hourly capacity, then the 24-hour wind history.
if (await page.getByTestId("capacity-forecast").count()) {
  await scrollTo(page, "[data-testid=capacity-forecast]");
  // Panels above may still be loading; settle on the chart before the long frame.
  await sleep(800);
  await page.evaluate(() => {
    const el = document.querySelector("[data-testid=capacity-forecast]");
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: "instant" });
  });
  await sleep(300);
  await snap(page, 2400);
}
await scrollTo(page, "[data-testid=history-panel]");
await snap(page, 2400);

// 5. Capacity simulation: more demand → delays build up.
await page.evaluate(() => {
  document.getElementById("capacity").scrollIntoView();
  window.scrollBy(0, -80);
});
await sleep(400);
await snap(page, 1500);
const cap = page.getByTestId("capacity-panel");
const slider = cap.getByRole("slider").first();
const start = Number(await slider.inputValue());
for (let v = start; v <= start + 14; v += 2) {
  await slider.fill(String(v));
  await sleep(150);
  await snap(page, 260);
}
await snap(page, 1800);

// 5b. Close a runway and see where the traffic goes.
const closure = cap.locator("button[aria-pressed]").first();
if (await closure.count()) {
  await closure.click();
  await sleep(1000);
  await page.evaluate(() => document.querySelector("[data-testid=closure-impact]")?.scrollIntoView({ block: "center" }));
  await sleep(300);
  await snap(page, 2800);
}

// 6. Share the scenario.
await cap.getByRole("button", { name: /Copy link/ }).click();
await sleep(200);
await snap(page, 1800);

// 6b. Compare two airports.
await page.goto(BASE + "/compare?a=LTFM&b=EGLL");
await page.getByText("movements/h").nth(1).waitFor({ timeout: 20000 });
await page.evaluate(() => window.scrollTo(0, 160));
await sleep(500);
await snap(page, 2800);

// 7. Turkish interface.
await page.getByRole("radio", { name: "tr" }).click();
await sleep(600);
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(400);
await snap(page, 2500);

await browser.close();

// Encode.
const gif = GIFEncoder();
for (const f of frames) {
  const palette = quantize(f.data, 256);
  const index = applyPalette(f.data, palette);
  gif.writeFrame(index, f.width, f.height, { palette, delay: f.delay });
}
gif.finish();
fs.writeFileSync(OUT, gif.bytes());
console.log(`${OUT}: ${frames.length} frames, ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB`);
