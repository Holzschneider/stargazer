/**
 * Compiles the star/constellation dataset used by the app.
 *
 * Inputs (downloaded once, publicly available):
 *  - HYG star database v4.0 (https://github.com/astronexus/HYG-Database, CC BY-SA 2.5)
 *  - Stellarium "modern" sky culture (https://github.com/Stellarium/stellarium, GPLv2)
 *
 * Output: src/data/dataset.json — inlined into the app bundle, no server needed.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = process.env.RAW_DIR ?? join(root, 'raw-data');
const HYG_CSV = join(RAW_DIR, 'hygdata_v40.csv');
const SKYCULTURE = join(RAW_DIR, 'modern_index.json');
const OUT = join(root, 'src', 'data', 'dataset.json');

const MAG_LIMIT = 6.2; // naked-eye limit, ~9k stars
const NAME_MAG_LIMIT = 2.5; // keep proper names for bright stars

const ZODIAC = {
  Ari: '♈', Tau: '♉', Gem: '♊', Cnc: '♋', Leo: '♌', Vir: '♍',
  Lib: '♎', Sco: '♏', Sgr: '♐', Cap: '♑', Aqr: '♒', Psc: '♓',
};

// --- parse sky culture first so we know which HIPs the lines need ---
const culture = JSON.parse(readFileSync(SKYCULTURE, 'utf8'));
const rawCons = [];
const neededHips = new Set();
for (const c of culture.constellations ?? []) {
  const abbr = c.id.split(' ').pop();
  const polylines = [];
  for (const line of c.lines ?? []) {
    const poly = line.filter((v) => Number.isInteger(v));
    if (poly.length >= 2) {
      polylines.push(poly);
      for (const hip of poly) neededHips.add(hip);
    }
  }
  if (!polylines.length) continue;
  rawCons.push({
    abbr,
    name: c.common_name?.native || c.common_name?.english || abbr,
    en: c.common_name?.english || '',
    polylines,
  });
}

// --- parse HYG csv (simple split is fine: quoted fields never contain commas here) ---
const lines = readFileSync(HYG_CSV, 'utf8').split('\n');
const header = lines[0].replace(/"/g, '').split(',');
const col = Object.fromEntries(header.map((h, i) => [h, i]));

const stars = []; // flat: [raRad, decRad, mag, ci] per star
const hipToIndex = new Map();
const names = {};
let kept = 0;

for (let i = 1; i < lines.length; i++) {
  const row = lines[i];
  if (!row) continue;
  const f = row.split(',');
  const id = f[col.id];
  if (id === '0') continue; // the Sun
  const mag = parseFloat(f[col.mag]);
  const hip = f[col.hip] ? parseInt(f[col.hip], 10) : null;
  const wanted = mag <= MAG_LIMIT || (hip !== null && neededHips.has(hip));
  if (!wanted || !Number.isFinite(mag)) continue;

  const ra = parseFloat(f[col.rarad]);
  const dec = parseFloat(f[col.decrad]);
  if (!Number.isFinite(ra) || !Number.isFinite(dec)) continue;
  let ci = parseFloat(f[col.ci]);
  if (!Number.isFinite(ci)) ci = 0.5;

  const idx = kept++;
  stars.push(
    Math.round(ra * 1e5) / 1e5,
    Math.round(dec * 1e5) / 1e5,
    Math.round(mag * 100) / 100,
    Math.round(ci * 100) / 100,
  );
  if (hip !== null && !hipToIndex.has(hip)) hipToIndex.set(hip, idx);

  const proper = f[col.proper]?.replace(/"/g, '').trim();
  if (proper && proper !== 'Sol' && mag <= NAME_MAG_LIMIT) names[idx] = proper;
}

// --- resolve constellation polylines to star indices ---
let dropped = 0;
const constellations = rawCons.map((c) => {
  const segs = [];
  for (const poly of c.polylines) {
    for (let i = 0; i < poly.length - 1; i++) {
      const a = hipToIndex.get(poly[i]);
      const b = hipToIndex.get(poly[i + 1]);
      if (a === undefined || b === undefined) { dropped++; continue; }
      segs.push(a, b);
    }
  }
  return {
    abbr: c.abbr,
    name: c.name,
    en: c.en,
    sym: ZODIAC[c.abbr] ?? (c.abbr === 'Oph' ? '⛎' : null),
    zodiac: c.abbr in ZODIAC,
    segs,
  };
}).filter((c) => c.segs.length > 0);

const out = {
  meta: {
    stars: kept,
    constellations: constellations.length,
    sources: [
      'HYG Database v4.0 (astronexus.com, CC BY-SA 2.5)',
      'Stellarium modern sky culture (stellarium.org, GPLv2)',
    ],
  },
  stars,
  names,
  constellations,
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out));
const kb = Math.round(JSON.stringify(out).length / 1024);
console.log(`stars: ${kept}, constellations: ${constellations.length}, dropped segments: ${dropped}, size: ${kb} KB`);
