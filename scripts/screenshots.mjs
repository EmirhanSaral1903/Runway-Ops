// Capture README screenshots from a running site using a local Chromium-based
// browser over the Chrome DevTools Protocol (no extra dependencies).
//
// Usage: node scripts/screenshots.mjs [baseUrl]
//   BROWSER=/path/to/chrome node scripts/screenshots.mjs http://localhost:3000
//   ONLY=guide-5 node scripts/screenshots.mjs   (only files whose name contains it)
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.argv[2] ?? "https://runway-ops-nu.vercel.app";
const OUT = "docs/screenshots";
const PORT = 9333;

const CANDIDATES = [
  process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

// In-page helpers used by `prepare` scripts (run in the page context).
const PAGE_HELPERS = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Set a React-controlled input/select and fire the event React listens to.
  const setValue = (el, value) => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  };
  const perf = () => document.querySelector("[data-testid=performance-panel]");
`;

/** Section whose <h2> contains `text` (case-insensitive) — used to crop shots. */
const sectionByHeading = (text) =>
  `[...document.querySelectorAll("h2")].find((h) => h.textContent.toLowerCase().includes(${JSON.stringify(
    text.toLowerCase(),
  )}))?.closest("section")`;

const SHOTS = [
  // Overview images.
  { file: "home.png", path: "/", locale: "en", width: 1440, height: 900, ready: "Popular airports" },
  { file: "airport-ltfm.png", path: "/airport/LTFM", locale: "en", width: 1440, height: 1250, ready: "Recommended runway" },
  { file: "airport-ltfm-tr.png", path: "/airport/LTFM", locale: "tr", width: 1440, height: 1250, ready: "Önerilen pist" },
  { file: "mobile-egll.png", path: "/airport/EGLL", locale: "en", width: 390, height: 1700, ready: "Recommended runway", mobile: true },

  // Step-by-step usage guide.
  {
    file: "guide-1-search.png",
    path: "/",
    locale: "en",
    width: 1200,
    height: 720,
    ready: "Popular airports",
    wait: 1500,
    prepare: `setValue(document.querySelector("main input[type=search]"), "istanbul"); await sleep(2500);`,
  },
  { file: "guide-2-overview.png", path: "/airport/EHAM", locale: "en", width: 1440, height: 900, ready: "Recommended runway" },
  // Traffic shots use the recorded busy hour, so they look the same at any time of day.
  { file: "guide-3-traffic.png", path: "/airport/EGLL?demo=1", locale: "en", width: 1440, height: 2600, ready: "Recommended runway", wait: 8000, clip: sectionByHeading("Live traffic") },
  { file: "guide-3b-sequence.png", path: "/airport/EGLL?demo=1", locale: "en", width: 1440, height: 3000, ready: "Recommended runway", wait: 8000, clip: `document.querySelector("[data-testid=arrival-sequence]")` },
  { file: "guide-3c-demo.png", path: "/airport/EGLL?demo=1", locale: "en", width: 1440, height: 900, ready: "Recommended runway", wait: 8000 },
  { file: "guide-4-runways.png", path: "/airport/LTFM", locale: "en", width: 1440, height: 2600, ready: "Recommended runway", wait: 2000, clip: sectionByHeading("Runway analysis") },
  {
    file: "guide-4b-forecast.png",
    path: "/airport/KDEN",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Runway forecast (TAF)",
    wait: 6000,
    clip: `document.querySelector("[data-testid=forecast-panel]")`,
  },
  {
    file: "guide-4c-history.png",
    path: "/airport/LTFM",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Runway changes",
    wait: 2000,
    clip: `document.querySelector("[data-testid=history-panel]")`,
  },
  {
    file: "guide-4d-capacity-forecast.png",
    path: "/airport/KDEN",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Runway capacity by hour",
    wait: 3000,
    clip: `document.querySelector("[data-testid=capacity-forecast]")`,
  },
  {
    file: "guide-4e-delay-outlook.png",
    path: "/airport/EGLL?demo=1",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Delay outlook",
    wait: 20000,
    clip: `document.querySelector("[data-testid=delay-outlook]")`,
  },
  {
    file: "guide-9-api.png",
    path: "/developers",
    locale: "en",
    width: 1280,
    height: 1000,
    ready: "Public API",
    wait: 500,
  },
  {
    file: "guide-9b-embed.png",
    path: "/developers",
    locale: "en",
    width: 1280,
    height: 2400,
    ready: "Embeddable card",
    wait: 4000,
    clip: `document.querySelector("[data-testid=embed-docs]")`,
  },
  {
    file: "guide-8-compare.png",
    path: "/compare?a=LTFM&b=EGLL",
    locale: "en",
    width: 1280,
    height: 1700,
    ready: "Lowest: LTFM",
    wait: 1500,
    clip: `document.querySelector("main")`,
  },
  {
    file: "guide-5-takeoff.png",
    path: "/airport/LTFJ",
    locale: "en",
    width: 1440,
    height: 2600,
    ready: "Recommended runway",
    wait: 2000,
    prepare: `
      setValue(perf().querySelectorAll("select")[0], "B738");
      await sleep(300);
      setValue(perf().querySelector("input[type=range]"), "76000");
      await sleep(500);`,
    clip: `document.querySelector("[data-testid=performance-panel]")`,
  },
  {
    file: "guide-6-landing-tr.png",
    path: "/airport/LTFJ",
    locale: "tr",
    width: 1440,
    height: 2600,
    ready: "Önerilen pist",
    wait: 2000,
    prepare: `
      perf().querySelectorAll("button[role=tab]")[1].click();
      await sleep(300);
      setValue(perf().querySelectorAll("select")[2], "snow");
      await sleep(500);`,
    clip: `document.querySelector("[data-testid=performance-panel]")`,
  },
  {
    // Heathrow: two runways in segregated mode, demand close to capacity.
    file: "guide-7-capacity.png",
    path: "/airport/EGLL",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Recommended runway",
    wait: 2000,
    prepare: `
      const cap = document.querySelector("[data-testid=capacity-panel]");
      const [arr, dep] = cap.querySelectorAll("input[type=range]");
      setValue(arr, "40");
      await sleep(300);
      setValue(dep, "38");
      await sleep(800);`,
    clip: `document.querySelector("[data-testid=capacity-panel]")`,
  },
  {
    file: "guide-7b-closure.png",
    path: "/airport/EGLL",
    locale: "en",
    width: 1440,
    height: 3800,
    ready: "Recommended runway",
    wait: 2000,
    prepare: `
      const cap = document.querySelector("[data-testid=capacity-panel]");
      [...cap.querySelectorAll("button[aria-pressed]")].find((b) => b.textContent.includes("09L/27R")).click();
      await sleep(1200);`,
    clip: `document.querySelector("[data-testid=capacity-panel]")`,
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDebugger() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error("Browser did not start");
}

/** Minimal CDP client over the global WebSocket. */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const msgId = ++id;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  return { send, close: () => ws.close() };
}

async function main() {
  const browser = CANDIDATES.find((p) => existsSync(p));
  if (!browser) throw new Error("No Chromium-based browser found; set BROWSER=/path/to/chrome");
  mkdirSync(OUT, { recursive: true });
  const profile = mkdtempSync(join(tmpdir(), "runway-ops-shots-"));

  const proc = spawn(
    browser,
    [
      "--headless=new",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      "--hide-scrollbars",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    await waitForDebugger();
    for (const shot of SHOTS.filter((s) => !process.env.ONLY || s.file.includes(process.env.ONLY))) {
      const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
      const cdp = await connect(target.webSocketDebuggerUrl);
      await cdp.send("Page.enable");
      await cdp.send("Runtime.enable");
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: shot.width,
        height: shot.height,
        deviceScaleFactor: shot.mobile ? 2 : 1,
        mobile: !!shot.mobile,
      });
      await cdp.send("Network.enable");
      await cdp.send("Network.setCookie", { name: "locale", value: shot.locale, url: BASE });
      await cdp.send("Page.navigate", { url: BASE + shot.path });

      // Wait for the page's own data (METAR) to render, then give map tiles time.
      const deadline = Date.now() + 30_000;
      for (;;) {
        const { result } = await cdp.send("Runtime.evaluate", {
          // innerText reflects CSS text-transform, so compare case-insensitively.
          expression: `document.body.innerText.toLocaleLowerCase(${JSON.stringify(shot.locale)}).includes(${JSON.stringify(
            shot.ready.toLocaleLowerCase(shot.locale),
          )})`,
        });
        if (result.value) break;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for "${shot.ready}" on ${shot.path}`);
        await sleep(300);
      }
      // On larger screens the interactive map loads on the first user input;
      // a mouse move stands in for the visitor.
      if (!shot.mobile) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4 });
      await sleep(shot.wait ?? 8000);

      if (shot.prepare) {
        await cdp.send("Runtime.evaluate", {
          expression: `(async () => { ${PAGE_HELPERS} ${shot.prepare} })()`,
          awaitPromise: true,
        });
      }

      // Hide overlays injected by the hosting platform (e.g. the Vercel
      // Toolbar shown on *.vercel.app) — they aren't part of the app.
      const { result: removed } = await cdp.send("Runtime.evaluate", {
        expression: `(() => {
          const own = new Set(["HEADER", "MAIN", "FOOTER", "SCRIPT", "NEXT-ROUTE-ANNOUNCER", "NEXTJS-PORTAL"]);
          const extra = [...document.body.children].filter((el) => !own.has(el.tagName) && el.tagName !== "DIV");
          // Browsers can also inject UI next to <body> (e.g. Edge assistant buttons).
          extra.push(...[...document.documentElement.children].filter((el) => el.tagName !== "HEAD" && el.tagName !== "BODY"));
          extra.forEach((el) => el.remove());
          return extra.map((el) => el.tagName.toLowerCase()).join(", ");
        })()`,
      });
      if (removed.value) console.log(`  removed overlay: ${removed.value}`);

      let clip;
      if (shot.clip) {
        const { result: rect } = await cdp.send("Runtime.evaluate", {
          expression: `(() => { const el = ${shot.clip}; if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, scale: 1 }; })()`,
          returnByValue: true,
        });
        if (!rect.value) throw new Error(`Clip target not found for ${shot.file}`);
        clip = rect.value;
      }

      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "png",
        ...(clip ? { clip, captureBeyondViewport: true } : {}),
      });
      writeFileSync(join(OUT, shot.file), Buffer.from(data, "base64"));
      console.log(`✓ ${shot.file}`);
      cdp.close();
    }
  } finally {
    proc.kill();
    await sleep(500);
    // The browser may still hold files briefly after exit (Windows); best effort.
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
