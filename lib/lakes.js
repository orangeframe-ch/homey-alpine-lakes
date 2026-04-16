'use strict';

const { LAKES, bySlug, localizeName } = require('./lake-catalog');
const { shoresFor, shoreById } = require('./lake-shores');

const DEFAULT_RADIUS_KM = 3;
const EARTH_R_KM = 6371;

function toRad(d) { return d * Math.PI / 180; }

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R_KM * Math.asin(Math.sqrt(a));
}

function radiusFor(lake) {
  return typeof lake.radius_km === 'number' ? lake.radius_km : DEFAULT_RADIUS_KM;
}

/**
 * Return the best-matching lake for a point, or null if no lake is within
 * its radius. If the point falls inside multiple radii, the nearest centroid
 * wins.
 */
function lakeForPoint(lat, lon) {
  let best = null;
  let bestDist = Infinity;
  for (const lake of LAKES) {
    const dist = haversineKm(lat, lon, lake.centroid[0], lake.centroid[1]);
    if (dist <= radiusFor(lake) && dist < bestDist) {
      best = lake;
      bestDist = dist;
    }
  }
  return best ? { lake: best, distance_km: bestDist } : null;
}

/**
 * Top-k nearest lakes to a point, sorted ascending by distance. No radius
 * filter — used for the pairing "Nearby" tab and "no lake nearby" hints.
 */
function nearestLakes(lat, lon, k = 10) {
  const ranked = LAKES.map((lake) => ({
    lake,
    distance_km: haversineKm(lat, lon, lake.centroid[0], lake.centroid[1]),
  }));
  ranked.sort((a, b) => a.distance_km - b.distance_km);
  return ranked.slice(0, k);
}

function listCatalog() {
  return LAKES.map((l) => ({
    slug: l.slug,
    country: l.country,
    model: l.model,
    centroid: l.centroid,
    names: l.names,
    shores: shoresFor(l.slug),
    hasShores: (l.model !== 'simstrat') && shoresFor(l.slug).length > 0,
  }));
}

module.exports = {
  lakeForPoint,
  nearestLakes,
  listCatalog,
  haversineKm,
  localizeName,
  bySlug,
  shoresFor,
  shoreById,
};
