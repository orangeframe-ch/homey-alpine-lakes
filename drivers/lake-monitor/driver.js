'use strict';

const Homey = require('homey');
const { listCatalog, lakeForPoint, nearestLakes, bySlug, shoresFor, shoreById } = require('../../lib/lakes');

class LakeMonitorDriver extends Homey.Driver {

  async onInit() {
    this.log('Lake Monitor driver initialized');
  }

  async onPair(session) {
    session.setHandler('getCatalog', async () => listCatalog());

    session.setHandler('getNearby', async () => {
      const lat = this.homey.geolocation.getLatitude();
      const lon = this.homey.geolocation.getLongitude();
      if (lat == null || lon == null) return { nearby: [], lat, lon };
      const nearby = nearestLakes(lat, lon, 10).map((n) => ({
        slug: n.lake.slug,
        country: n.lake.country,
        names: n.lake.names,
        model: n.lake.model,
        distance_km: Number(n.distance_km.toFixed(1)),
      }));
      return { nearby, lat, lon };
    });

    session.setHandler('resolveCoordinates', async ({ lat, lon }) => {
      if (typeof lat !== 'number' || typeof lon !== 'number') {
        throw new Error('Invalid coordinates');
      }
      const hit = lakeForPoint(lat, lon);
      if (!hit) {
        const closest = nearestLakes(lat, lon, 1)[0];
        const km = closest ? Math.round(closest.distance_km) : '?';
        const name = closest ? (closest.lake.names.en || closest.lake.slug) : '';
        throw new Error(`No supported lake nearby. Closest: ${name} (${km} km)`);
      }
      return {
        slug: hit.lake.slug,
        country: hit.lake.country,
        names: hit.lake.names,
        model: hit.lake.model,
        distance_km: Number(hit.distance_km.toFixed(1)),
      };
    });

    session.setHandler('buildDevice', async ({ slug, shoreId, lat, lon, lang }) => {
      const lake = bySlug(slug);
      if (!lake) throw new Error('Unknown lake slug');

      let coords;
      let shoreLabel = null;
      if (shoreId && lake.model !== 'simstrat') {
        const shore = shoreById(slug, shoreId);
        if (!shore) throw new Error('Unknown shore for this lake');
        coords = { lat: shore.lat, lon: shore.lon };
        shoreLabel = pickShoreName(shore, lang || 'en');
      } else if (typeof lat === 'number' && typeof lon === 'number') {
        coords = { lat, lon };
      } else {
        coords = { lat: lake.centroid[0], lon: lake.centroid[1] };
      }

      const baseName = pickName(lake, lang || 'en');
      const name = shoreLabel ? `${baseName} — ${shoreLabel}` : baseName;

      return {
        name,
        data: { id: `${slug}@${coords.lat.toFixed(4)},${coords.lon.toFixed(4)}` },
        store: {
          slug,
          country: lake.country,
          model: lake.model,
          fallback: lake.fallback || 'simstrat',
          lat: coords.lat,
          lon: coords.lon,
          shore_id: shoreId || null,
        },
        settings: {
          swimmable_threshold_c: 18,
          depth_m: 1,
        },
      };
    });
  }
}

function pickShoreName(shore, lang) {
  return (shore.names && (shore.names[lang] || shore.names.en)) || shore.id;
}

function pickName(lake, lang) {
  if (!lake) return '';
  return (lake.names && (lake.names[lang] || lake.names.en))
    || Object.values(lake.names || {})[0]
    || lake.slug;
}

module.exports = LakeMonitorDriver;
