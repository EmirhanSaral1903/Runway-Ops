// MapLibre runs tile parsing in a Web Worker. Bundlers can't serve that file
// reliably, so we copy it to /public and point MapLibre at it (see AirportMap).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/dist/maplibre-gl.mjs"));
const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), "../public");

// `public/` may not exist in a fresh checkout (git doesn't track empty dirs).
mkdirSync(publicDir, { recursive: true });
copyFileSync(join(dist, "maplibre-gl-worker.mjs"), join(publicDir, "maplibre-gl-worker.mjs"));
