'use strict';

const {
  POLL_INTERVAL_FAST_MIN,
  POLL_INTERVAL_SLOW_MIN,
  SUMMER_MONTHS,
  LATEST_TTL_MS,
} = require('./constants');

/**
 * App-level coalescer. Multiple devices subscribed to the same lake
 * (model, slug, depth) share a single API call.
 *
 * Subscribe a device with {key, fetcher, onReading} and the scheduler
 * fans out reads. Coalesce key is supplied by caller — typically
 * `${model}:${slug}:${depth_m}`.
 */
class Scheduler {
  constructor({ log = console.log } = {}) {
    this._log = log;
    this._subs = new Map(); // key → { fetcher, lastFetchedAt, lastResult, lastError, devices: Set, backoffStep }
    this._tickTimer = null;
  }

  start() {
    if (this._tickTimer) return;
    this._tickTimer = setInterval(() => this._tick(), 30 * 1000);
    this._tick();
  }

  stop() {
    if (this._tickTimer) clearInterval(this._tickTimer);
    this._tickTimer = null;
  }

  /**
   * @param {object} sub
   * @param {string} sub.key       coalesce key (e.g. "delft3d-flow:geneva:1")
   * @param {function} sub.fetcher async function returning the reading
   * @param {object} device        opaque token receiving readings
   * @param {function} onReading   called with (reading) on every successful fetch
   */
  subscribe({ key, fetcher, device, onReading }) {
    let entry = this._subs.get(key);
    if (!entry) {
      entry = { fetcher, lastFetchedAt: 0, lastResult: null, lastError: null, devices: new Map(), backoffStep: 0 };
      this._subs.set(key, entry);
    }
    entry.devices.set(device, onReading);
    // Push last-known result to the new subscriber immediately if available.
    if (entry.lastResult) {
      try { onReading(entry.lastResult); } catch (e) { /* ignore */ }
    }
  }

  unsubscribe({ key, device }) {
    const entry = this._subs.get(key);
    if (!entry) return;
    entry.devices.delete(device);
    if (entry.devices.size === 0) this._subs.delete(key);
  }

  /**
   * Force a refresh of the entry for `key` regardless of cadence.
   */
  async forceFetch(key) {
    const entry = this._subs.get(key);
    if (!entry) return null;
    return this._fetch(entry, key);
  }

  /** Fetch all subscribed lakes once, regardless of cadence. */
  async forceFetchAll() {
    const promises = [];
    for (const [key, entry] of this._subs.entries()) {
      promises.push(this._fetch(entry, key));
    }
    return Promise.allSettled(promises);
  }

  async _tick() {
    const intervalMs = currentIntervalMs();
    const now = Date.now();
    for (const [key, entry] of this._subs.entries()) {
      const due = now - entry.lastFetchedAt;
      const wait = Math.max(intervalMs, backoffMs(entry.backoffStep));
      if (due >= wait) {
        // fire-and-forget (each tick handles all due entries; failures don't block others)
        this._fetch(entry, key).catch(() => {});
      }
    }
  }

  async _fetch(entry, key) {
    entry.lastFetchedAt = Date.now();
    try {
      const reading = await entry.fetcher();
      entry.lastResult = reading;
      entry.lastError = null;
      entry.backoffStep = 0;
      for (const [device, onReading] of entry.devices.entries()) {
        try { onReading(reading); } catch (e) { /* swallow per-device errors */ }
      }
      return reading;
    } catch (err) {
      entry.lastError = err;
      entry.backoffStep = Math.min(entry.backoffStep + 1, 4);
      this._log(`[scheduler] ${key} fetch failed: ${err.message}`);
      // On persistent error keep serving last-known result via getStatus().
      throw err;
    }
  }

  /** Snapshot of the entire scheduler state, for the settings dashboard. */
  snapshot() {
    const out = [];
    for (const [key, entry] of this._subs.entries()) {
      out.push({
        key,
        deviceCount: entry.devices.size,
        lastFetchedAt: entry.lastFetchedAt,
        lastError: entry.lastError ? entry.lastError.message : null,
        backoffStep: entry.backoffStep,
        latest: entry.lastResult,
        ageMs: entry.lastFetchedAt ? Date.now() - entry.lastFetchedAt : null,
      });
    }
    return out;
  }
}

function currentIntervalMs() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const hour = now.getHours();
  const isSummer = SUMMER_MONTHS.has(month);
  const isDay = hour >= 7 && hour < 21;
  const minutes = (isSummer && isDay) ? POLL_INTERVAL_FAST_MIN : POLL_INTERVAL_SLOW_MIN;
  return Math.min(minutes * 60 * 1000, LATEST_TTL_MS);
}

function backoffMs(step) {
  // 0 → 0 (use normal cadence), 1 → 1m, 2 → 5m, 3 → 15m, 4 → 30m
  const ladder = [0, 60, 300, 900, 1800];
  return (ladder[step] || 1800) * 1000;
}

module.exports = { Scheduler };
