# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Bump patch version — required before every install (otherwise the install no-ops silently)
node bump-version.js

# Install on Homey Pro Test (192.168.2.11)
homey app install

# Validate before publishing
homey app validate --level publish

# Publish to App Store
# 1. Pre-populate .homeychangelog.json with en+nl+de+fr entries
# 2. node bump-version.js
# 3. y = proceed with uncommitted changes, n = don't bump again
(echo "y"; sleep 2; echo "n") | homey app publish

# Regenerate placeholder store images (atmospheric Alpine gradient — replace with real
# photography before publishing per Homey App Store rules)
python3 scripts/build-store-images.py

# Regenerate the 1024x1024 widget preview images
python3 scripts/build-widget-previews.py
```

No test suite. No linter. `homey app install` internally runs `homey app build` (homeycompose).

Logs: `homey app log` does not exist. Use `homey app run` for live console or the Settings UI live log viewer.

## Architecture

```
Alplakes API (alplakes-api.eawag.ch)
  ↓
AlplakesClient  ──  time-window construction, snap-distance guard, metadata cache
  ↓
Scheduler      ──  coalesces fetches per (model, slug, depth_m); fan-out to subscribers
  ↓
              ┌── paired devices (drivers/lake-monitor/device.js) → capabilities + device triggers
              ├── primary lake (app.js internal) → app-level triggers without any paired device
              └── widget API (widgets/lake-temperature/api.js) → heatmap + header data
```

**`app.js` is the only orchestrator.** It owns the `AlplakesClient`, `Scheduler`, paired-device set, primary-lake subsystem, all flow-card registration, and every widget/API bridge method. Driver device/driver files are thin — `device.js` just maps scheduler readings onto capabilities + fires device triggers.

### Hybrid source model

The app runs in **two modes simultaneously**:

1. **Primary lake** (app settings, no device required). Stored under `homey.settings.get('primaryLake')` with `{enabled, mode: auto|slug|coordinates, slug, lat, lon, threshold_c, depth_m}`. `_applyPrimaryFromSettings` resolves the lake (auto = nearest to Homey geolocation) and subscribes it to the scheduler using a symbol as the device token. Fires `primary_became_swimmable`, `primary_dropped_below`, `primary_temperature_changed` at the app level.
2. **Paired devices** — one per lake per shore. `data.id = ${slug}@${lat.toFixed(4)},${lon.toFixed(4)}` so the same lake can be paired again with a different shore. Devices self-register with the app in `device.onInit()` via `app.registerDevice(this)`.

Both subscribe to the same `Scheduler` keyed by `${model}:${slug}:${depth_m}`, so two devices on the same lake at the same depth share **one** Alplakes call.

### Lake data model

- `lib/lake-catalog.js` — 80+ Alpine lakes. Each entry: `{slug, country, model, fallback, centroid: [lat, lon], radius_km, names: {en, de, fr, it, ...}}`. Names stay as **endonyms** (local language — "Lac Léman", "Vierwaldstättersee", "Lago di Garda") with an English variant where useful.
- `lib/lake-shores.js` — curated shore points (town coords) for the 11 3D Delft3D-Flow lakes only. Simstrat lakes have no spatial resolution so shores are meaningless for them.
- `lib/lakes.js` — `lakeForPoint(lat, lon)` does a centroid + `radius_km` Haversine membership check (no bundled polygons). `nearestLakes(lat, lon, k)` for the pair "Nearby" tab.

### Alplakes API gotchas (lib/alplakes-client.js)

- **No "latest" shortcut** — every point/layer query needs an explicit `YYYYMMDDHHMM` start/end in UTC. Reliable pattern: `now-3h..now-1h`. Tighter windows sometimes 404 with "No timesteps available".
- **3D response shape:** `{time, lat, lng, depth:{data}, distance:{data}, variables:{temperature:{data}, u:{data}, v:{data}}}`. `distance.data` is the snap-to-nearest-grid-cell distance — reject >2000 m because the API does not validate lake membership.
- **1D Simstrat response shape:** `{time, depth:{data}, variables:{T:{data}, ...}}` — no lat/lng, no u/v, temperature key is `T` not `temperature`.
- **Model fallback:** on `ModelUnavailableError` (404) for a 3D model, retry with `simstrat` (`_buildFetcher` handles this). Surface the data, don't surface the error.
- **Rate limit:** min 1 s spacing between calls via `_throttledGet`. Metadata endpoints cached 24 h.

### Scheduler (lib/scheduler.js)

- Single `setInterval(tick, 30s)` loops over subscriptions. A subscription is due when `now - lastFetchedAt >= max(intervalMs, backoffMs)`.
- Interval: 30 min during summer (May–Sep) daytime (07:00–21:00 local); 180 min otherwise. Computed per tick (no per-device timers).
- Backoff ladder on errors: 0 → 1m → 5m → 15m → 30m. On persistent failure, callers keep serving `entry.lastResult` (stale-cache).
- `forceFetch(key)` fired on both `subscribeDevice` and `_applyPrimaryFromSettings` so widgets/settings see data within seconds of install, not on the next tick.

### Widget (widgets/lake-temperature/)

Full-frame heatmap. Everything runs in the browser — no coprocessor.

- **Basemap:** CartoDB Positron (minimal grayscale, global) as base. For Swiss lakes, swisstopo `ch.swisstopo.pixelkarte-grau` overlaid on top; tiles outside Switzerland fail silently and the CartoDB layer shows through. Both are free, no API key, Web Mercator (EPSG:3857).
- **Heatmap:** renders every valid cell as a quadrilateral from the `/simulations/layer` grid, then clips to a polygon extracted from the grid's boundary edges (stitched into rings, smoothed with midpoint quadratic curves). 100% opacity, faint white outline stroke. Simstrat lakes have no 2D grid → widget draws a single temperature-coloured marker at the centroid instead.
- **Zoom:** `chooseZoom` picks the largest zoom at which the bbox fits within 98% of `(canvasW, canvasH - TOP_SAFE - BOTTOM_SAFE)`. For devices with a shore or custom coords (`hasFocus: true` in the source object), `bboxFor` returns a 2.5 km bbox around the focus point instead of the whole lake.
- **Safe zones:** `TOP_SAFE=46`, `BOTTOM_SAFE=42`. Two overlay bars (`rgba(245,245,245,0.82)` light / `rgba(41,49,57,0.82)` dark — matches MeteoSwiss widget palette) sit on top of the map. Map is vertically centred between them so the lake never slides under either bar.
- **Source picker:** tap the lake name → full-widget picker page slides in (z-index: 10). Header label shows the shore-only form ("Lausanne") when a shore is set; picker list shows the full form ("Lake Geneva — Lausanne") for disambiguation. Source selection is **dynamic from `getWidgetOverview()`** — primary + every paired device. Widget settings support only static dropdown values at compose time, so the picker lives inside the widget body (not in widget settings).

## Homey SDK gotchas

- **`device.setName()` does not exist in SDK3** — the user owns the device title. To show a shore label programmatically, write to the `lake_name` capability (a string sensor shown on the tile) instead.
- **Widget settings are declarative only** — `type: "autocomplete"` is not supported (causes a React "Objects are not valid as a React child" crash). Dropdown values are frozen at compose time; anything dynamic must live inside the widget's own `public/index.html`.
- **Widget CSP / external fetches** — loading basemap tiles via `<img>` and `drawImage` onto a canvas is fine. Do not try to read pixels back (`getImageData`) from cross-origin tiles — that's CORS-restricted.
- **Pair views** — `Homey` is injected as a global. Do **not** use `onHomeyReady`, do **not** call `Homey.ready()`, do **not** `<script src="/homey.js">`. Just run your script inline.
- **Direct-create pairing** — instead of the `list_devices` → `add_devices` template chain, the pair view builds a device payload via the driver's `buildDevice` handler and calls `Homey.createDevice(device).then(() => Homey.done())`. Single view, no white-screen bugs. See `drivers/lake-monitor/pair/select_lake.html`.
- **Validation warnings** — flow conditions `temperature_above` / `temperature_below` emit `titleFormatted is missing` warnings. They still validate against `publish` but the warnings are expected; adding `titleFormatted` will silence them.

## Attribution (mandatory)

- **Data:** "Data: Eawag — Alplakes (alplakes.eawag.ch). Lake simulations by Eawag SURF." — in settings page.
- **Widget tile credits:** `© swisstopo · © CARTO · © OSM · Eawag Alplakes` for Swiss lakes; `© CARTO · © OpenStreetMap · Eawag Alplakes` elsewhere.
- Alplakes is Apache-2.0 software with no explicit data licence; usage is free. Decision on record: **do not** proactively email Eawag.

## Before first App Store publish

- Replace placeholder store images (`assets/images/*.png`) with real Alpine lake photography. The current gradients are offline-generated; Homey App Store rejects "big 2-D unicolored shapes on monochrome background".
- Replace driver images (`drivers/lake-monitor/assets/images/*.png`) with proper white-background device illustrations (they are currently the driver icon flattened on white).
