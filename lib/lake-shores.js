'use strict';

/**
 * Curated shore points for 3D lakes (Delft3D-Flow or MITgcm).
 *
 * Keyed by Alplakes slug; each entry lists common swimming spots or
 * notable towns along the shore. Temperature varies significantly
 * along long lakes in summer, so the 3D point query returns a
 * different value per location.
 *
 * Only the well-known cities carry full 13-language exonyms; small
 * villages keep their endonym plus an English variant where helpful.
 * `shoreById` + the widget's label resolver fall back to English,
 * then to the endonym, so missing translations never break the UI.
 *
 * For 1D Simstrat lakes no shores are defined — the model is a
 * single water column and spatial variation does not exist.
 */

const SHORES = {
  geneva: [
    { id: 'geneve',     lat: 46.2090, lon: 6.1430,
      names: { en: 'Geneva', fr: 'Genève', de: 'Genf', it: 'Ginevra',
               nl: 'Genève', sv: 'Genève', no: 'Genève', es: 'Ginebra',
               da: 'Genève', pl: 'Genewa', ru: 'Женева', ko: '제네바', ar: 'جنيف' } },
    { id: 'nyon',       lat: 46.3833, lon: 6.2333, names: { en: 'Nyon',        fr: 'Nyon' } },
    { id: 'morges',     lat: 46.5110, lon: 6.4960, names: { en: 'Morges',      fr: 'Morges' } },
    { id: 'lausanne',   lat: 46.5080, lon: 6.6320,
      names: { en: 'Lausanne', fr: 'Lausanne', de: 'Lausanne', it: 'Losanna',
               nl: 'Lausanne', sv: 'Lausanne', no: 'Lausanne', es: 'Lausana',
               da: 'Lausanne', pl: 'Lozanna', ru: 'Лозанна', ko: '로잔', ar: 'لوزان' } },
    { id: 'vevey',      lat: 46.4620, lon: 6.8440, names: { en: 'Vevey',       fr: 'Vevey' } },
    { id: 'montreux',   lat: 46.4320, lon: 6.9120, names: { en: 'Montreux',    fr: 'Montreux' } },
    { id: 'evian',      lat: 46.4010, lon: 6.5860, names: { en: 'Évian-les-Bains', fr: 'Évian-les-Bains' } },
    { id: 'thonon',     lat: 46.3730, lon: 6.4790, names: { en: 'Thonon-les-Bains', fr: 'Thonon-les-Bains' } },
    { id: 'yvoire',     lat: 46.3680, lon: 6.3240, names: { en: 'Yvoire',      fr: 'Yvoire' } },
  ],
  zurich: [
    { id: 'zurich',     lat: 47.3550, lon: 8.5410,
      names: { en: 'Zurich', de: 'Zürich', fr: 'Zurich', it: 'Zurigo',
               nl: 'Zürich', sv: 'Zürich', no: 'Zürich', es: 'Zúrich',
               da: 'Zürich', pl: 'Zurych', ru: 'Цюрих', ko: '취리히', ar: 'زيورخ' } },
    { id: 'kusnacht',   lat: 47.3180, lon: 8.5860, names: { en: 'Küsnacht',    de: 'Küsnacht' } },
    { id: 'meilen',     lat: 47.2710, lon: 8.6410, names: { en: 'Meilen',      de: 'Meilen' } },
    { id: 'stafa',      lat: 47.2440, lon: 8.7230, names: { en: 'Stäfa',       de: 'Stäfa' } },
    { id: 'rapperswil', lat: 47.2260, lon: 8.8210, names: { en: 'Rapperswil',  de: 'Rapperswil' } },
    { id: 'wadenswil',  lat: 47.2290, lon: 8.6700, names: { en: 'Wädenswil',   de: 'Wädenswil' } },
    { id: 'thalwil',    lat: 47.2920, lon: 8.5650, names: { en: 'Thalwil',     de: 'Thalwil' } },
  ],
  biel: [
    { id: 'biel',       lat: 47.1370, lon: 7.2470,
      names: { en: 'Biel/Bienne', de: 'Biel', fr: 'Bienne', it: 'Bienne',
               nl: 'Biel', sv: 'Biel', no: 'Biel', es: 'Biel',
               da: 'Biel', pl: 'Biel', ru: 'Биль', ko: '빌', ar: 'بيل' } },
    { id: 'neuenstadt', lat: 47.0820, lon: 7.0810, names: { en: 'La Neuveville', de: 'Neuenstadt', fr: 'La Neuveville' } },
    { id: 'twann',      lat: 47.0960, lon: 7.1530, names: { en: 'Twann',       de: 'Twann', fr: 'Douanne' } },
    { id: 'erlach',     lat: 47.0410, lon: 7.1000, names: { en: 'Erlach',      de: 'Erlach', fr: 'Cerlier' } },
  ],
  lugano: [
    { id: 'lugano',     lat: 46.0050, lon: 8.9540,
      names: { en: 'Lugano', it: 'Lugano', de: 'Lugano', fr: 'Lugano',
               nl: 'Lugano', sv: 'Lugano', no: 'Lugano', es: 'Lugano',
               da: 'Lugano', pl: 'Lugano', ru: 'Лугано', ko: '루가노', ar: 'لوغانو' } },
    { id: 'paradiso',   lat: 45.9930, lon: 8.9480, names: { en: 'Paradiso',    it: 'Paradiso' } },
    { id: 'morcote',    lat: 45.9200, lon: 8.9150, names: { en: 'Morcote',     it: 'Morcote' } },
    { id: 'melide',     lat: 45.9500, lon: 8.9430, names: { en: 'Melide',      it: 'Melide' } },
    { id: 'caslano',    lat: 45.9700, lon: 8.8810, names: { en: 'Caslano',     it: 'Caslano' } },
  ],
  greifensee: [
    { id: 'uster',      lat: 47.3440, lon: 8.7180, names: { en: 'Uster',       de: 'Uster' } },
    { id: 'greifen',    lat: 47.3710, lon: 8.6780, names: { en: 'Greifensee',  de: 'Greifensee' } },
    { id: 'maur',       lat: 47.3430, lon: 8.6690, names: { en: 'Maur',        de: 'Maur' } },
  ],
  murten: [
    { id: 'murten',     lat: 46.9270, lon: 7.1180,
      names: { en: 'Murten', de: 'Murten', fr: 'Morat', it: 'Morat',
               nl: 'Murten', sv: 'Murten', no: 'Murten', es: 'Murten',
               da: 'Murten', pl: 'Murten', ru: 'Муртен', ko: '무르텐', ar: 'مورتن' } },
    { id: 'avenches',   lat: 46.8810, lon: 7.0370, names: { en: 'Avenches',    fr: 'Avenches', de: 'Wiflisburg' } },
    { id: 'muntelier',  lat: 46.9340, lon: 7.1180, names: { en: 'Muntelier',   de: 'Muntelier' } },
  ],
  joux: [
    { id: 'lesentlac',  lat: 46.6040, lon: 6.2680, names: { en: 'Le Pont',     fr: 'Le Pont' } },
    { id: 'lesent',     lat: 46.6400, lon: 6.2310, names: { en: 'Le Sentier',  fr: 'Le Sentier' } },
  ],
  ageri: [
    { id: 'unterageri', lat: 47.1340, lon: 8.5870, names: { en: 'Unterägeri',  de: 'Unterägeri' } },
    { id: 'oberageri',  lat: 47.1310, lon: 8.6290, names: { en: 'Oberägeri',   de: 'Oberägeri' } },
    { id: 'morgarten',  lat: 47.0980, lon: 8.6390, names: { en: 'Morgarten',   de: 'Morgarten' } },
  ],
  hallwil: [
    { id: 'meisterschwanden', lat: 47.3270, lon: 8.2130, names: { en: 'Meisterschwanden', de: 'Meisterschwanden' } },
    { id: 'beinwil',    lat: 47.2700, lon: 8.2140, names: { en: 'Beinwil am See', de: 'Beinwil am See' } },
    { id: 'birrwil',    lat: 47.2940, lon: 8.2110, names: { en: 'Birrwil',     de: 'Birrwil' } },
    { id: 'mosen',      lat: 47.2520, lon: 8.2190, names: { en: 'Mosen',       de: 'Mosen' } },
  ],
  stmoritz: [
    { id: 'stmoritzbad', lat: 46.4960, lon: 9.8340, names: { en: 'St. Moritz Bad', de: 'St. Moritz Bad' } },
    { id: 'stmoritzdorf', lat: 46.4970, lon: 9.8450, names: { en: 'St. Moritz Dorf', de: 'St. Moritz Dorf' } },
  ],
  garda: [
    { id: 'peschiera',  lat: 45.4400, lon: 10.6890, names: { en: 'Peschiera',  it: 'Peschiera del Garda' } },
    { id: 'sirmione',   lat: 45.4970, lon: 10.6070,
      names: { en: 'Sirmione', it: 'Sirmione', de: 'Sirmione', fr: 'Sirmione',
               nl: 'Sirmione', sv: 'Sirmione', no: 'Sirmione', es: 'Sirmione',
               da: 'Sirmione', pl: 'Sirmione', ru: 'Сирмионе', ko: '시르미오네', ar: 'سيرميوني' } },
    { id: 'desenzano',  lat: 45.4690, lon: 10.5400, names: { en: 'Desenzano',  it: 'Desenzano del Garda' } },
    { id: 'salo',       lat: 45.6060, lon: 10.5200, names: { en: 'Salò',       it: 'Salò' } },
    { id: 'gardone',    lat: 45.6230, lon: 10.5800, names: { en: 'Gardone Riviera', it: 'Gardone Riviera' } },
    { id: 'limone',     lat: 45.8140, lon: 10.7900, names: { en: 'Limone sul Garda', it: 'Limone sul Garda' } },
    { id: 'riva',       lat: 45.8850, lon: 10.8410,
      names: { en: 'Riva del Garda', it: 'Riva del Garda', de: 'Reif',
               fr: 'Riva del Garda', nl: 'Riva del Garda', sv: 'Riva del Garda',
               no: 'Riva del Garda', es: 'Riva del Garda', da: 'Riva del Garda',
               pl: 'Riva del Garda', ru: 'Рива-дель-Гарда', ko: '리바델가르다',
               ar: 'ريفا ديل غاردا' } },
    { id: 'malcesine',  lat: 45.7650, lon: 10.8100, names: { en: 'Malcesine',  it: 'Malcesine' } },
    { id: 'torbole',    lat: 45.8680, lon: 10.8800, names: { en: 'Torbole',    it: 'Torbole' } },
    { id: 'garda',      lat: 45.5750, lon: 10.7110, names: { en: 'Garda',      it: 'Garda' } },
    { id: 'bardolino',  lat: 45.5470, lon: 10.7220, names: { en: 'Bardolino',  it: 'Bardolino' } },
    { id: 'lazise',     lat: 45.5050, lon: 10.7370, names: { en: 'Lazise',     it: 'Lazise' } },
  ],
};

function shoresFor(slug) {
  return SHORES[slug] || [];
}

function shoreById(slug, shoreId) {
  const list = SHORES[slug] || [];
  return list.find((s) => s.id === shoreId) || null;
}

module.exports = { SHORES, shoresFor, shoreById };
