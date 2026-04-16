'use strict';

const Homey = require('homey');
const {
  SWIMMABLE_DEFAULT_C,
  MIN_TEMP_DELTA_C,
  TRIGGER_COOLDOWN_MS,
} = require('../../lib/constants');

class LakeMonitorDevice extends Homey.Device {

  async onInit() {
    const store = this.getStore();
    this._slug = store.slug;
    this._model = store.model || 'simstrat';
    this._fallback = store.fallback || 'simstrat';
    this._lat = store.lat;
    this._lon = store.lon;
    this._shoreId = store.shore_id || null;

    this._lastTemp = null;
    this._wasSwimmable = null;
    this._lastTriggerAt = 0;

    // Make sure currents capability only exists for 3D lakes.
    if (this._model === 'simstrat' && this.hasCapability('measure_water_current')) {
      try { await this.removeCapability('measure_water_current'); } catch (e) { /* ignore */ }
    }
    if (this._model !== 'simstrat' && !this.hasCapability('measure_water_current')) {
      try { await this.addCapability('measure_water_current'); } catch (e) { /* ignore */ }
    }

    await this.setCapabilityValue('lake_name', this.getName()).catch(() => {});

    const app = this.homey.app;
    if (app && typeof app.registerDevice === 'function') {
      app.registerDevice(this);
    }
  }

  async onDeleted() {
    const app = this.homey.app;
    if (app && typeof app.unregisterDevice === 'function') {
      app.unregisterDevice(this);
    }
  }

  async onSettings({ newSettings }) {
    const app = this.homey.app;
    if (app && typeof app.deviceSettingsChanged === 'function') {
      app.deviceSettingsChanged(this, newSettings);
    }
  }

  /** Subscription key for the app-level scheduler. */
  getSubscriptionKey() {
    const depth = (this.getSetting('depth_m') ?? 1);
    return `${this._model}:${this._slug}:${depth}`;
  }

  getRequest() {
    return {
      model: this._model,
      lake: this._slug,
      lat: this._lat,
      lng: this._lon,
      depth_m: this.getSetting('depth_m') ?? 1,
    };
  }

  /** Called by the app when a fresh reading arrives. */
  async onReading(reading) {
    if (!reading) return;
    const temp = Number(reading.temperature);
    if (Number.isNaN(temp)) return;

    await this.setCapabilityValue('measure_water_temperature', round1(temp)).catch(() => {});
    if (this.hasCapability('measure_water_current')) {
      await this.setCapabilityValue(
        'measure_water_current',
        reading.currentSpeed != null ? round2(reading.currentSpeed) : null,
      ).catch(() => {});
    }
    await this.setCapabilityValue('lake_last_update', formatTime(reading.time)).catch(() => {});

    const threshold = Number(this.getSetting('swimmable_threshold_c') ?? SWIMMABLE_DEFAULT_C);
    const swimmable = temp >= threshold;
    await this.setCapabilityValue('lake_swimmable', swimmable).catch(() => {});
    await this.setCapabilityValue('alarm_generic', swimmable).catch(() => {});

    const tokens = {
      temperature: round1(temp),
      lake_name: this.getName(),
    };

    // temperature_changed (delta gate)
    if (this._lastTemp == null || Math.abs(temp - this._lastTemp) >= MIN_TEMP_DELTA_C) {
      const delta = this._lastTemp == null ? 0 : round1(temp - this._lastTemp);
      this._fireDeviceTrigger('temperature_changed', { ...tokens, delta }).catch(() => {});
      this._lastTemp = temp;
    }

    // became_swimmable / dropped_below
    if (this._wasSwimmable == null) {
      this._wasSwimmable = swimmable;
    } else if (!this._wasSwimmable && swimmable) {
      if (this._cooldownElapsed()) {
        this._fireDeviceTrigger('became_swimmable', tokens).catch(() => {});
        this._lastTriggerAt = Date.now();
      }
      this._wasSwimmable = true;
    } else if (this._wasSwimmable && !swimmable) {
      if (this._cooldownElapsed()) {
        this._fireDeviceTrigger('dropped_below', tokens).catch(() => {});
        this._lastTriggerAt = Date.now();
      }
      this._wasSwimmable = false;
    }
  }

  _cooldownElapsed() {
    return Date.now() - this._lastTriggerAt > TRIGGER_COOLDOWN_MS;
  }

  async _fireDeviceTrigger(id, tokens) {
    try {
      const card = this.homey.flow.getDeviceTriggerCard(id);
      await card.trigger(this, tokens);
    } catch (e) {
      this.log(`Trigger ${id} failed: ${e.message}`);
    }
  }
}

function round1(n) { return Math.round(n * 10) / 10; }
function round2(n) { return Math.round(n * 100) / 100; }

function formatTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  } catch (e) {
    return '';
  }
}

function pad2(n) { return String(n).padStart(2, '0'); }

module.exports = LakeMonitorDevice;
