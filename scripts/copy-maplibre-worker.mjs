// MapLibre runs tile parsing in a Web Worker. Bundlers can't serve that file
// reliably, so we copy it to /public and point MapLibre at it (see AirportMap).
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/dist/maplibre-gl.mjs"));
copyFileSync(join(dist, "maplibre-gl-worker.mjs"), "public/maplibre-gl-worker.mjs");
