'use strict';

const Homey = require('homey');
const { AlplakesClient, ModelUnavailableError } = require('./lib/alplakes-client');
const { Scheduler } = require('./lib/scheduler');
const { listCatalog, nearestLakes, bySlug, lakeForPoint, shoresFor, shoreById } = require('./lib/lakes');
const {
  SWIMMABLE_DEFAULT_C,
  MIN_TEMP_DELTA_C,
  TRIGGER_COOLDOWN_MS,
} = require('./lib/constants');

const PRIMARY_SETTINGS_KEY = 'primaryLake';

class AlpineLakesApp extends Homey.App {

  async onInit() {
    this.log('Alpine Lakes app starting');

    this._client = new AlplakesClient({ log: (m) => this.log(m) });
    this._scheduler = new Scheduler({ log: (m) => this.log(m) });
    this._scheduler.start();

    this._devices = new Set();

    // App-level triggers
    this._anySwimmableCard       = this.homey.flow.getTriggerCard('any_lake_swimmable');
    this._primarySwimmableCard   = this.homey.flow.getTriggerCard('primary_became_swimmable');
    this._primaryDroppedCard     = this.homey.flow.getTriggerCard('primary_dropped_below');
    this._primaryTempChangedCard = this.homey.flow.getTriggerCard('primary_temperature_changed');

    // Action: refresh
    this.homey.flow
      .getActionCard('refresh_now')
      .registerRunListener(async (args) => {
        if (args.device && typeof args.device.getSubscriptionKey === 'function') {
          await this._scheduler.forceFetch(args.device.getSubscriptionKey());
        }
        return true;
      });

    // Conditions
    this.homey.flow
      .getConditionCard('temperature_above')
      .registerRunListener(async (args) => {
        const t = args.device.getCapabilityValue('measure_water_temperature');
        return typeof t === 'number' && t > Number(args.temperature);
      });
    this.homey.flow
      .getConditionCard('temperature_below')
      .registerRunListener(async (args) => {
        const t = args.device.getCapabilityValue('measure_water_temperature');
        return typeof t === 'number' && t < Number(args.temperature);
      });
    this.homey.flow
      .getConditionCard('is_swimmable')
      .registerRunListener(async (args) => Boolean(args.device.getCapabilityValue('lake_swimmable')));

    // Primary-lake subsystem — runs without any paired device.
    this._primary = null;  // { slug, model, lat, lon, depth_m, threshold_c, lastTemp, wasSwim, lastTrigger, subKey, reading }
    await this._applyPrimaryFromSettings();

    this.log('Alpine Lakes app ready');
  }

  // ---- Device registry (paired devices) ----

  registerDevice(device) {
    if (this._devices.has(device)) return;
    this._devices.add(device);
    this._subscribeDevice(device);
  }

  unregisterDevice(device) {
    this._devices.delete(device);
    this._scheduler.unsubscribe({
      key: device.getSubscriptionKey(),
      device,
    });
  }

  deviceSettingsChanged(device /* , newSettings */) {
    try { this._scheduler.unsubscribe({ key: device.getSubscriptionKey(), device }); } catch (e) { /* */ }
    this._subscribeDevice(device);
  }

  _subscribeDevice(device) {
    const key = device.getSubscriptionKey();
    const req = device.getRequest();
    const fetcher = this._buildFetcher(req);
    this._scheduler.subscribe({
      key,
      fetcher,
      device,
      onReading: async (reading) => {
        try {
          const wasSwim = device.getCapabilityValue('lake_swimmable');
          await device.onReading(reading);
          const isSwim = device.getCapabilityValue('lake_swimmable');
          if (!wasSwim && isSwim) {
            await this._anySwimmableCard.trigger({
              temperature: round1(reading.temperature),
              lake_name: device.getName(),
            }).catch(() => {});
          }
        } catch (e) {
          this.log(`onReading dispatch error: ${e.message}`);
        }
      },
    });
    this._scheduler.forceFetch(key).catch(() => {});
  }

  _buildFetcher(req) {
    return async () => {
      try {
        return await this._client.fetchLatestPoint(req);
      } catch (err) {
        if (err instanceof ModelUnavailableError && req.model !== 'simstrat') {
          this.log(`Falling back to simstrat for ${req.lake}`);
          return this._client.fetchLatestPoint({ ...req, model: 'simstrat' });
        }
        throw err;
      }
    };
  }

  // ---- Primary-lake subsystem ----

  _getPrimarySettings() {
    const raw = this.homey.settings.get(PRIMARY_SETTINGS_KEY);
    return raw && typeof raw === 'object' ? raw : {
      enabled: true,
      mode: 'auto',
      slug: null,
      lat: null,
      lon: null,
      threshold_c: SWIMMABLE_DEFAULT_C,
      depth_m: 1,
    };
  }

  _resolvePrimaryLake(settings) {
    if (!settings.enabled) return null;
    if (settings.mode === 'slug' && settings.slug) {
      const lake = bySlug(settings.slug);
      if (lake) {
        return {
          slug: lake.slug,
          model: lake.model,
          lat: lake.centroid[0],
          lon: lake.centroid[1],
          lake,
        };
      }
    }
    if (settings.mode === 'coordinates'
      && typeof settings.lat === 'number' && typeof settings.lon === 'number') {
      const hit = lakeForPoint(settings.lat, settings.lon);
      if (hit) {
        return {
          slug: hit.lake.slug,
          model: hit.lake.model,
          lat: settings.lat,
          lon: settings.lon,
          lake: hit.lake,
        };
      }
    }
    // Auto → nearest to Homey geolocation
    const hLat = this.homey.geolocation.getLatitude();
    const hLon = this.homey.geolocation.getLongitude();
    if (typeof hLat !== 'number' || typeof hLon !== 'number') return null;
    const nearest = nearestLakes(hLat, hLon, 1)[0];
    if (!nearest) return null;
    return {
      slug: nearest.lake.slug,
      model: nearest.lake.model,
      lat: nearest.lake.centroid[0],
      lon: nearest.lake.centroid[1],
      lake: nearest.lake,
    };
  }

  async _applyPrimaryFromSettings() {
    const settings = this._getPrimarySettings();
    const resolved = this._resolvePrimaryLake(settings);

    // Unsubscribe previous primary
    if (this._primary && this._primary.subKey) {
      this._scheduler.unsubscribe({ key: this._primary.subKey, device: this._primaryToken });
      this._primary = null;
    }

    if (!resolved) {
      this.log('Primary lake not resolved (disabled or no geolocation)');
      return;
    }

    this._primaryToken = this._primaryToken || Symbol('primary');

    const depth_m = Math.max(0, Math.min(50, Number(settings.depth_m) || 1));
    const threshold_c = Math.max(5, Math.min(28, Number(settings.threshold_c) || SWIMMABLE_DEFAULT_C));

    const req = { model: resolved.model, lake: resolved.slug, lat: resolved.lat, lng: resolved.lon, depth_m };
    const subKey = `${req.model}:${req.lake}:${depth_m}`;

    this._primary = {
      slug: resolved.slug,
      model: resolved.model,
      lat: resolved.lat,
      lon: resolved.lon,
      depth_m,
      threshold_c,
      lake: resolved.lake,
      subKey,
      lastTemp: null,
      wasSwim: null,
      lastTriggerAt: 0,
      reading: null,
      resolvedName: displayName(resolved.lake, this.homey.i18n.getLanguage()),
    };

    this.log(`Primary lake: ${this._primary.resolvedName} (${subKey})`);

    this._scheduler.subscribe({
      key: subKey,
      fetcher: this._buildFetcher(req),
      device: this._primaryToken,
      onReading: (reading) => this._handlePrimaryReading(reading),
    });

    // Fire an immediate fetch so the widget / settings page shows a reading
    // without waiting for the scheduler's next tick.
    this._scheduler.forceFetch(subKey).catch(() => {});
  }

  _handlePrimaryReading(reading) {
    if (!this._primary || !reading) return;
    const p = this._primary;
    p.reading = reading;

    const temp = Number(reading.temperature);
    if (Number.isNaN(temp)) return;

    const name = p.resolvedName || p.slug;
    const tokens = { temperature: round1(temp), lake_name: name };

    // temperature_changed
    if (p.lastTemp == null || Math.abs(temp - p.lastTemp) >= MIN_TEMP_DELTA_C) {
      const delta = p.lastTemp == null ? 0 : round1(temp - p.lastTemp);
      this._primaryTempChangedCard.trigger({ ...tokens, delta }).catch(() => {});
      p.lastTemp = temp;
    }

    // swimmable state
    const swim = temp >= p.threshold_c;
    if (p.wasSwim == null) {
      p.wasSwim = swim;
    } else if (!p.wasSwim && swim) {
      if (Date.now() - p.lastTriggerAt > TRIGGER_COOLDOWN_MS) {
        this._primarySwimmableCard.trigger(tokens).catch(() => {});
        p.lastTriggerAt = Date.now();
      }
      p.wasSwim = true;
    } else if (p.wasSwim && !swim) {
      if (Date.now() - p.lastTriggerAt > TRIGGER_COOLDOWN_MS) {
        this._primaryDroppedCard.trigger(tokens).catch(() => {});
        p.lastTriggerAt = Date.now();
      }
      p.wasSwim = false;
    }
  }

  // ---- API methods (called from api.js) ----

  async getStatus() {
    const devices = [];
    for (const d of this._devices) {
      const slug = d._slug;
      const shores = d._model !== 'simstrat' ? shoresFor(slug) : [];
      devices.push({
        id: d.getData().id,
        name: d.getName(),
        slug,
        is3d: d._model !== 'simstrat',
        hasShores: shores.length > 0,
        shores,
        shoreId: d._shoreId || null,
        temperature: d.getCapabilityValue('measure_water_temperature'),
        currentSpeed: d.hasCapability('measure_water_current') ? d.getCapabilityValue('measure_water_current') : null,
        swimmable: d.getCapabilityValue('lake_swimmable'),
        lastUpdate: d.getCapabilityValue('lake_last_update'),
        threshold: d.getSetting('swimmable_threshold_c'),
      });
    }
    const primary = this._primary ? {
      slug: this._primary.slug,
      model: this._primary.model,
      name: this._primary.resolvedName,
      threshold_c: this._primary.threshold_c,
      depth_m: this._primary.depth_m,
      temperature: this._primary.reading ? round1(this._primary.reading.temperature) : null,
      currentSpeed: this._primary.reading && this._primary.reading.currentSpeed != null
        ? round2(this._primary.reading.currentSpeed) : null,
      swimmable: this._primary.reading
        ? this._primary.reading.temperature >= this._primary.threshold_c : null,
      time: this._primary.reading ? this._primary.reading.time : null,
    } : null;
    return {
      primary,
      devices,
      scheduler: this._scheduler.snapshot(),
    };
  }

  async getCatalog() {
    return listCatalog();
  }

  async getWidgetOverview() {
    const status = await this.getStatus();
    const sources = [];
    /* eslint-disable-next-line no-unused-vars */
    const _ = status; // status only used for primary info below
    if (status.primary) {
      const lake = bySlug(status.primary.slug);
      const p = this._primary;
      const focusLat = p && p.lat ? p.lat : (lake ? lake.centroid[0] : null);
      const focusLon = p && p.lon ? p.lon : (lake ? lake.centroid[1] : null);
      sources.push({
        kind: 'primary',
        id: 'primary',
        name: status.primary.name || 'Primary lake',
        label: status.primary.name || 'Primary lake',
        slug: status.primary.slug,
        model: status.primary.model,
        is3d: status.primary.model !== 'simstrat',
        country: lake ? lake.country : null,
        centroid: lake ? lake.centroid : null,
        radius_km: lake ? (lake.radius_km || null) : null,
        focus: (focusLat != null && focusLon != null) ? [focusLat, focusLon] : null,
        hasFocus: !!(p && p.lake && (Math.abs(focusLat - p.lake.centroid[0]) > 0.005
          || Math.abs(focusLon - p.lake.centroid[1]) > 0.005)),
        temperature: status.primary.temperature,
        swimmable: status.primary.swimmable,
        time: status.primary.time,
        threshold: status.primary.threshold_c,
      });
    }
    const lang = this.homey.i18n.getLanguage();
    for (const d of this._devices) {
      const slug = d._slug;
      const lake = bySlug(slug);
      const hasFocus = !!d._shoreId
        || (lake && (Math.abs(d._lat - lake.centroid[0]) > 0.005
          || Math.abs(d._lon - lake.centroid[1]) > 0.005));
      const shore = d._shoreId ? shoreById(slug, d._shoreId) : null;
      const shoreLabel = shore
        ? ((shore.names && (shore.names[lang] || shore.names.en)) || shore.id)
        : null;
      sources.push({
        kind: 'device',
        id: d.getData().id,
        name: d.getName(),
        label: shoreLabel || d.getName(),
        slug,
        model: d._model === 'simstrat' ? 'simstrat' : d._model,
        is3d: d._model !== 'simstrat',
        country: lake ? lake.country : null,
        centroid: lake ? lake.centroid : null,
        radius_km: lake ? (lake.radius_km || null) : null,
        focus: [d._lat, d._lon],
        hasFocus,
        temperature: d.getCapabilityValue('measure_water_temperature'),
        swimmable: d.getCapabilityValue('lake_swimmable'),
        time: null,
        lastUpdate: d.getCapabilityValue('lake_last_update'),
        threshold: d.getSetting('swimmable_threshold_c'),
      });
    }
    return { sources };
  }

  async getWidgetSourceForSlug({ slug } = {}) {
    const lake = bySlug(slug);
    if (!lake) throw new Error('Unknown lake');
    const req = {
      model: lake.model,
      lake: lake.slug,
      lat: lake.centroid[0],
      lng: lake.centroid[1],
      depth_m: 1,
    };
    let reading = null;
    try {
      reading = await this._client.fetchLatestPoint(req);
    } catch (err) {
      if (err instanceof ModelUnavailableError && req.model !== 'simstrat') {
        reading = await this._client.fetchLatestPoint({ ...req, model: 'simstrat' }).catch(() => null);
      }
    }
    const lang = this.homey.i18n.getLanguage();
    const displayName = (lake.names && (lake.names[lang] || lake.names.en)) || lake.slug;
    return {
      kind: 'slug',
      id: lake.slug,
      name: displayName,
      slug: lake.slug,
      model: lake.model,
      is3d: lake.model !== 'simstrat',
      country: lake.country,
      centroid: lake.centroid,
      radius_km: lake.radius_km || null,
      focus: null,
      hasFocus: false,
      temperature: reading ? Number(reading.temperature.toFixed(1)) : null,
      swimmable: reading ? reading.temperature >= 18 : null,
      time: reading ? reading.time : null,
    };
  }

  async getWidgetSourceOptions({ query } = {}) {
    const { sources } = await this.getWidgetOverview();
    const q = (query || '').toLowerCase();
    const results = sources
      .filter((s) => !q || (s.name || '').toLowerCase().includes(q))
      .map((s) => ({
        id: s.id,
        name: s.kind === 'primary' ? `⭐ ${s.name}` : s.name,
        description: s.kind === 'primary' ? 'Primary lake' : 'Paired device',
      }));
    return results;
  }

  async getWidgetLayer({ slug, model }) {
    if (!slug || !model) throw new Error('slug and model required');
    if (model === 'simstrat') return { layer: null, reason: 'no_spatial_data' };

    const { ALPLAKES_HOST } = require('./lib/constants');
    const httpsGet = require('./lib/https-get');
    try {
      const meta = await this._client.getMetadata3D();
      let lakeMeta = null;
      if (Array.isArray(meta)) {
        for (const m of meta) {
          if (m.model !== model) continue;
          const found = (m.lakes || []).find((l) => l.name === slug);
          if (found) { lakeMeta = found; break; }
        }
      }
      const endDate = lakeMeta && lakeMeta.end_date ? new Date(lakeMeta.end_date) : new Date();
      endDate.setMinutes(0, 0, 0);
      endDate.setHours(endDate.getHours() - 1);
      const yyyymmddhhmm = `${endDate.getUTCFullYear()}${pad2(endDate.getUTCMonth() + 1)}${pad2(endDate.getUTCDate())}${pad2(endDate.getUTCHours())}00`;
      const path = `/simulations/layer/${model}/${slug}/${yyyymmddhhmm}/1`;
      const data = await new Promise((resolve, reject) => {
        httpsGet(ALPLAKES_HOST, path, (err, json) => err ? reject(err) : resolve(json));
      });
      return { layer: data, time: data && data.time };
    } catch (err) {
      return { layer: null, error: err.message };
    }
  }

  async setDeviceShore({ deviceId, shoreId }) {
    const device = Array.from(this._devices).find((d) => {
      try { return d.getData().id === deviceId; } catch (e) { return false; }
    });
    if (!device) throw new Error('Device not found');
    const slug = device._slug;
    const baseLake = bySlug(slug);
    if (!baseLake) throw new Error('Unknown lake');

    let lat = baseLake.centroid[0];
    let lon = baseLake.centroid[1];
    let shoreLabel = null;
    if (shoreId) {
      const shore = shoreById(slug, shoreId);
      if (!shore) throw new Error('Unknown shore for this lake');
      lat = shore.lat;
      lon = shore.lon;
      shoreLabel = (shore.names && (shore.names[this.homey.i18n.getLanguage()] || shore.names.en)) || shore.id;
    }

    // Unsubscribe current
    try { this._scheduler.unsubscribe({ key: device.getSubscriptionKey(), device }); } catch (e) { /* */ }

    // Update device store + displayed name
    await device.setStoreValue('lat', lat).catch(() => {});
    await device.setStoreValue('lon', lon).catch(() => {});
    await device.setStoreValue('shore_id', shoreId || null).catch(() => {});
    device._lat = lat;
    device._lon = lon;
    device._shoreId = shoreId || null;

    const base = (baseLake.names && (baseLake.names[this.homey.i18n.getLanguage()] || baseLake.names.en)) || slug;
    const displayName = shoreLabel ? `${base} — ${shoreLabel}` : base;
    await device.setCapabilityValue('lake_name', displayName).catch(() => {});

    // Re-subscribe with new coords
    this._subscribeDevice(device);

    return { ok: true, lat, lon, displayName };
  }

  async getNearbyLakes() {
    const lat = this.homey.geolocation.getLatitude();
    const lon = this.homey.geolocation.getLongitude();
    if (lat == null || lon == null) return { lat, lon, nearby: [] };
    const nearby = nearestLakes(lat, lon, 10).map((n) => ({
      slug: n.lake.slug,
      country: n.lake.country,
      names: n.lake.names,
      model: n.lake.model,
      distance_km: Number(n.distance_km.toFixed(1)),
    }));
    return { lat, lon, nearby };
  }

  async getLocation() {
    return {
      lat: this.homey.geolocation.getLatitude(),
      lon: this.homey.geolocation.getLongitude(),
      language: this.homey.i18n.getLanguage(),
    };
  }

  async forceUpdate() {
    await this._scheduler.forceFetchAll();
    return { ok: true };
  }

  async getPrimary() {
    return {
      settings: this._getPrimarySettings(),
      resolved: this._primary ? {
        slug: this._primary.slug,
        name: this._primary.resolvedName,
        model: this._primary.model,
      } : null,
    };
  }

  async setPrimary(input) {
    const current = this._getPrimarySettings();
    const next = { ...current, ...(input || {}) };
    // sanity
    if (next.mode && !['auto', 'slug', 'coordinates'].includes(next.mode)) {
      throw new Error('Invalid mode');
    }
    if (typeof next.threshold_c === 'number') {
      next.threshold_c = Math.max(5, Math.min(28, next.threshold_c));
    }
    if (typeof next.depth_m === 'number') {
      next.depth_m = Math.max(0, Math.min(50, next.depth_m));
    }
    this.homey.settings.set(PRIMARY_SETTINGS_KEY, next);
    await this._applyPrimaryFromSettings();
    return this.getPrimary();
  }
}

function displayName(lake, lang) {
  if (!lake) return '';
  return (lake.names && (lake.names[lang] || lake.names.en))
    || Object.values(lake.names || {})[0]
    || lake.slug;
}

function round1(n) { return Math.round(Number(n) * 10) / 10; }
function round2(n) { return Math.round(Number(n) * 100) / 100; }
function pad2(n) { return String(n).padStart(2, '0'); }

module.exports = AlpineLakesApp;
