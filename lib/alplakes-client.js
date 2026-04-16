'use strict';

const httpsGet = require('./https-get');
const {
  ALPLAKES_HOST,
  DEFAULT_DEPTH_M,
  METADATA_TTL_MS,
  MIN_REQUEST_SPACING_MS,
  MAX_SNAP_DISTANCE_M,
} = require('./constants');

class ModelUnavailableError extends Error {
  constructor(msg) { super(msg); this.name = 'ModelUnavailableError'; }
}

function pad2(n) { return String(n).padStart(2, '0'); }

/** Format a JS Date into Alplakes `YYYYMMDDHHMM` (UTC). */
function fmtAlp(date) {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}`;
}

/**
 * Build a recent time window that reliably returns the latest available
 * timestep. Alplakes has no "latest" shortcut; cadences vary by lake/model
 * (delft3d-flow/geneva runs every 3 h, simstrat often hourly), so a narrow
 * window can fall entirely between two timesteps and return 400
 * "No timesteps available". 12 h back → 1 h ahead covers all known cadences
 * and _parseLatest picks the most recent non-null sample.
 */
function latestWindow(now = new Date()) {
  const start = new Date(now.getTime() - 12 * 60 * 60 * 1000);
  const end = new Date(now.getTime() + 60 * 60 * 1000);
  return [fmtAlp(start), fmtAlp(end)];
}

function get(hostname, path) {
  return new Promise((resolve, reject) => {
    httpsGet(hostname, path, (err, json) => {
      if (err) reject(err);
      else resolve(json);
    });
  });
}

class AlplakesClient {
  constructor({ log = console.log } = {}) {
    this._log = log;
    this._meta3d = { data: null, fetchedAt: 0 };
    this._meta1d = { data: null, fetchedAt: 0 };
    this._lastRequestAt = 0;
  }

  async _throttledGet(path) {
    const now = Date.now();
    const wait = Math.max(0, this._lastRequestAt + MIN_REQUEST_SPACING_MS - now);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this._lastRequestAt = Date.now();
    return get(ALPLAKES_HOST, path);
  }

  async getMetadata3D() {
    if (this._meta3d.data && Date.now() - this._meta3d.fetchedAt < METADATA_TTL_MS) {
      return this._meta3d.data;
    }
    const data = await this._throttledGet('/simulations/metadata');
    this._meta3d = { data, fetchedAt: Date.now() };
    return data;
  }

  async getMetadata1D() {
    if (this._meta1d.data && Date.now() - this._meta1d.fetchedAt < METADATA_TTL_MS) {
      return this._meta1d.data;
    }
    const data = await this._throttledGet('/simulations/1d/metadata');
    this._meta1d = { data, fetchedAt: Date.now() };
    return data;
  }

  /**
   * Fetch latest temperature at a point.
   *
   * @param {object} opts
   * @param {string} opts.model   "delft3d-flow", "mitgcm", or "simstrat"
   * @param {string} opts.lake    Alplakes slug
   * @param {number} [opts.lat]   Required for 3D models
   * @param {number} [opts.lng]   Required for 3D models
   * @param {number} [opts.depth_m=1]
   * @returns {Promise<{ temperature:number, time:string, depth_m:number,
   *                    currentSpeed:?number, distance_m:?number, model:string }>}
   */
  async fetchLatestPoint({ model, lake, lat, lng, depth_m = DEFAULT_DEPTH_M }) {
    const [start, end] = latestWindow();
    let path;
    if (model === 'simstrat') {
      path = `/simulations/1d/point/simstrat/${lake}/${start}/${end}/${depth_m}`;
    } else {
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        throw new Error('3D point query requires lat/lng');
      }
      path = `/simulations/point/${model}/${lake}/${start}/${end}/${depth_m}/${lat}/${lng}`;
    }

    let data;
    try {
      data = await this._throttledGet(path);
    } catch (err) {
      if (err.status === 404) {
        throw new ModelUnavailableError(`No data for ${model}/${lake}`);
      }
      throw err;
    }

    return this._parseLatest(data, { model, depth_m });
  }

  _parseLatest(data, { model, depth_m }) {
    // Alplakes responses: { time: [...], variables: { temperature:{ data:[...]}, u:{...}, v:{...} }, depth:{ data:<number> }, distance:<m> }
    // Simstrat 1D slightly different: { time: [...], variables: { T:{ data:[...] }, ... } }
    const times = data.time || [];
    if (!times.length) throw new Error('Empty time series from Alplakes');

    const vars = data.variables || {};
    const tempSeries = (vars.temperature && vars.temperature.data)
      || (vars.T && vars.T.data) || [];

    const uSeries = vars.u && vars.u.data;
    const vSeries = vars.v && vars.v.data;

    // Find last non-null reading.
    let idx = times.length - 1;
    while (idx >= 0 && (tempSeries[idx] == null || Number.isNaN(tempSeries[idx]))) {
      idx -= 1;
    }
    if (idx < 0) throw new Error('No valid temperature in response window');

    const temperature = Number(tempSeries[idx]);
    const time = times[idx];
    let currentSpeed = null;
    if (Array.isArray(uSeries) && Array.isArray(vSeries)
      && uSeries[idx] != null && vSeries[idx] != null) {
      currentSpeed = Math.sqrt(uSeries[idx] ** 2 + vSeries[idx] ** 2);
    }

    const snappedDepth = data.depth && (data.depth.data != null)
      ? Number(data.depth.data) : depth_m;

    const distance = data.distance && data.distance.data != null
      ? Number(data.distance.data) : null;
    if (distance != null && distance > MAX_SNAP_DISTANCE_M) {
      throw new Error(`Alplakes snapped ${Math.round(distance)}m away — likely off-lake`);
    }

    return {
      temperature,
      time,
      depth_m: snappedDepth,
      currentSpeed,
      distance_m: distance,
      model,
    };
  }
}

module.exports = { AlplakesClient, ModelUnavailableError, fmtAlp, latestWindow };
