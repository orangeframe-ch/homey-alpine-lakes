'use strict';

const ALPLAKES_HOST = 'alplakes-api.eawag.ch';

const DEFAULT_DEPTH_M = 1;

// Dynamic polling cadence — summer daytime vs off-season/nighttime.
const POLL_INTERVAL_FAST_MIN = 30;   // summer daytime
const POLL_INTERVAL_SLOW_MIN = 180;  // nighttime / winter

// Summer months in the northern hemisphere (1-indexed).
const SUMMER_MONTHS = new Set([5, 6, 7, 8, 9]);

const SWIMMABLE_DEFAULT_C = 18;

// Guard against the Alplakes API snapping to a distant grid cell.
const MAX_SNAP_DISTANCE_M = 2000;

// Minimum temperature delta (°C) between readings to fire "temperature_changed".
const MIN_TEMP_DELTA_C = 0.2;

// Cooldown between repeated "became swimmable" / "dropped below" triggers.
const TRIGGER_COOLDOWN_MS = 30 * 60 * 1000;

// Metadata cache TTL (24h).
const METADATA_TTL_MS = 24 * 60 * 60 * 1000;

// Per-lake latest-value cache TTL (15 min).
const LATEST_TTL_MS = 15 * 60 * 1000;

// Minimum spacing between HTTPS calls to Alplakes (be a good citizen).
const MIN_REQUEST_SPACING_MS = 1000;

// Swim-friendly temperature palette: blue → green → red.
// Used by the v2 heatmap widget; defined here so the settings page can preview.
const TEMP_STOPS = [
  { t: 5,  color: [0x1e, 0x3a, 0x8a] }, // deep blue (cold)
  { t: 10, color: [0x2b, 0x6c, 0xb0] },
  { t: 14, color: [0x34, 0xa0, 0xb5] },
  { t: 18, color: [0x3c, 0xb3, 0x71] }, // green (swimmable threshold)
  { t: 22, color: [0xe8, 0xc7, 0x2f] },
  { t: 25, color: [0xe2, 0x7c, 0x3c] },
  { t: 28, color: [0xc0, 0x39, 0x2b] }, // red (warm)
];

module.exports = {
  ALPLAKES_HOST,
  DEFAULT_DEPTH_M,
  POLL_INTERVAL_FAST_MIN,
  POLL_INTERVAL_SLOW_MIN,
  SUMMER_MONTHS,
  SWIMMABLE_DEFAULT_C,
  MAX_SNAP_DISTANCE_M,
  MIN_TEMP_DELTA_C,
  TRIGGER_COOLDOWN_MS,
  METADATA_TTL_MS,
  LATEST_TTL_MS,
  MIN_REQUEST_SPACING_MS,
  TEMP_STOPS,
};
