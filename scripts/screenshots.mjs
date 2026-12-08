// Capture README screenshots from a running site using a local Chromium-based
// browser over the Chrome DevTools Protocol (no extra dependencies).
//
// Usage: node scripts/screenshots.mjs [baseUrl]
//   BROWSER=/path/to/chrome node scripts/screenshots.mjs http://localhost:3000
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

const SHOTS = [
  { file: "home.png", path: "/", locale: "en", width: 1440, height: 900, ready: "Popular airports" },
  { file: "airport-ltfm.png", path: "/airport/LTFM", locale: "en", width: 1440, height: 1250, ready: "Recommended runway" },
  { file: "airport-ltfm-tr.png", path: "/airport/LTFM", locale: "tr", width: 1440, height: 1250, ready: "Önerilen pist" },
  { file: "mobile-egll.png", path: "/airport/EGLL", locale: "en", width: 390, height: 1700, ready: "Recommended runway", mobile: true },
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
    for (const shot of SHOTS) {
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
      await sleep(8000);

      // Hide overlays injected by the hosting platform (e.g. the Vercel
      // Toolbar shown on *.vercel.app) — they aren't part of the app.
      const { result: removed } = await cdp.send("Runtime.evaluate", {
        expression: `(() => {
          const own = new Set(["HEADER", "MAIN", "FOOTER", "SCRIPT", "NEXT-ROUTE-ANNOUNCER", "NEXTJS-PORTAL"]);
          const extra = [...document.body.children].filter((el) => !own.has(el.tagName) && el.tagName !== "DIV");
          extra.forEach((el) => el.remove());
          return extra.map((el) => el.tagName.toLowerCase()).join(", ");
        })()`,
      });
      if (removed.value) console.log(`  removed overlay: ${removed.value}`);

      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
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
